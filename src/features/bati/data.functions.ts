import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const getWorkspace = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const [organizations, assessments, roles, profile, invitations, people] = await Promise.all([
    context.supabase.from('organizations').select('*').order('created_at',{ascending:false}),
    context.supabase.from('assessments').select('*'),
    context.supabase.from('user_roles').select('*'),
    context.supabase.from('profiles').select('*').eq('id',context.userId).maybeSingle(),
    context.supabase.from('user_invitations').select('*').order('created_at',{ascending:false}),
    context.supabase.from('profiles').select('*'),
  ]);
  for(const result of [organizations,assessments,roles,profile,invitations,people]) if(result.error) throw new Error(result.error.message);
  return {organizations:organizations.data ?? [],assessments:assessments.data ?? [],roles:roles.data ?? [],profile:profile.data,invitations:invitations.data ?? [],people:people.data ?? [],userId:context.userId};
});
export const saveOrganization = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid().optional(),name:z.string().trim().min(2).max(150),sector:z.string().min(1),country:z.string().trim().min(2).max(80)})).handler(async ({data,context})=>{
  const {data:allowed,error:roleError}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'super_admin'});
  if(roleError || !allowed) throw new Error('Administrator access required');
  const values={name:data.name,sector:data.sector,country:data.country};
  const result=data.id ? await context.supabase.from('organizations').update(values).eq('id',data.id).select().single() : await context.supabase.from('organizations').insert(values).select().single();
  if(result.error) throw new Error(result.error.message);
  return result.data;
});
export const inviteUser = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({email:z.email(),organizationId:z.string().uuid().optional(),role:z.enum(['super_admin','assessor','client']),origin:z.url()})).handler(async ({data,context})=>{
  const {data:allowed,error}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'super_admin'});
  if(error || !allowed) throw new Error('Administrator access required');
  const origin=new URL(data.origin);
  const {getRequest}=await import('@tanstack/react-start/server');
  const requestOrigin=getRequest().headers.get('origin');
  if(origin.origin !== requestOrigin) throw new Error('Invalid invitation destination');
  if(data.role==='client' && !data.organizationId) throw new Error('Choose an organisation for the client');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const row=await supabaseAdmin.from('user_invitations').insert({email:data.email.toLowerCase(),role:data.role,organization_id:data.organizationId ?? null,invited_by:context.userId}).select().single();
  if(row.error) throw new Error(row.error.message);
  const invitation=await supabaseAdmin.auth.admin.inviteUserByEmail(data.email,{redirectTo:`${origin.origin}/accept-invitation`});
  if(invitation.error){await supabaseAdmin.from('user_invitations').delete().eq('id',row.data.id);throw new Error(invitation.error.message);}
  await supabaseAdmin.from('audit_logs').insert({actor_id:context.userId,action:`Invited ${data.role}`,organization_id:data.organizationId ?? null});
  return {success:true};
});
export const acceptInvitation = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async ({context})=>{
  const user=await context.supabase.auth.getUser();
  if(user.error || !user.data.user?.email) throw new Error('Sign in through your invitation link');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const result=await supabaseAdmin.from('user_invitations').select('*').eq('email',user.data.user.email.toLowerCase()).is('accepted_at',null).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(result.error || !result.data) throw new Error('No active invitation was found. Contact your administrator.');
  const invitation=result.data;
  const roleResult=await supabaseAdmin.from('user_roles').upsert({user_id:context.userId,role:invitation.role},{onConflict:'user_id,role'});
  if(roleResult.error) throw new Error(roleResult.error.message);
  if(invitation.organization_id){const member=await supabaseAdmin.from('organization_members').upsert({user_id:context.userId,organization_id:invitation.organization_id},{onConflict:'organization_id,user_id'});if(member.error) throw new Error(member.error.message);}
  const accepted=await supabaseAdmin.from('user_invitations').update({accepted_at:new Date().toISOString()}).eq('id',invitation.id);
  if(accepted.error) throw new Error(accepted.error.message);
  return {role:invitation.role};
});
