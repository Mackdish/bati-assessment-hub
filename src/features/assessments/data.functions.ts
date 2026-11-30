import {createServerFn} from '@tanstack/react-start';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {assessmentSchema,evaluationSchema} from './model';
export const getAssessmentWorkspace=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const [assessments,organizations,services,controls,evaluations,assignments,profiles,roles,history]=await Promise.all([
 context.supabase.from('assessments').select('*').order('created_at',{ascending:false}),context.supabase.from('organizations').select('*').order('name'),context.supabase.from('assessment_services').select('*').order('position'),context.supabase.from('controls').select('*').order('position'),context.supabase.from('control_assessments').select('*').order('created_at').limit(1000),context.supabase.from('assessment_assignments').select('*'),context.supabase.from('profiles').select('*'),context.supabase.from('user_roles').select('*'),context.supabase.from('assessment_history').select('*').order('created_at',{ascending:false}).limit(200)]);
 for(const r of [assessments,organizations,services,controls,evaluations,assignments,profiles,roles,history]) if(r.error) throw new Error(r.error.message);
 // Page evaluations beyond the Data API's default limit; totals must include the whole accessible population.
 const allEvaluations=[...(evaluations.data??[])];let offset=allEvaluations.length;
 while(offset>=1000){const r=await context.supabase.from('control_assessments').select('*').order('created_at').range(offset,offset+999);if(r.error) throw new Error(r.error.message);allEvaluations.push(...(r.data??[]));if((r.data?.length??0)<1000)break;offset+=1000;}
 return {assessments:assessments.data??[],organizations:organizations.data??[],services:services.data??[],controls:controls.data??[],evaluations:allEvaluations,assignments:assignments.data??[],profiles:profiles.data??[],roles:roles.data??[],history:history.data??[],userId:context.userId};
});
export const manageAssessment=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(assessmentSchema).handler(async({data,context})=>{
 const {data:allowed,error}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'super_admin'});if(error||!allowed)throw new Error('Administrator access required');
 const result=await context.supabase.rpc('manage_bati_assessment',{payload:data});if(result.error)throw new Error(result.error.message);return {id:result.data};
});
export const saveEvaluation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(evaluationSchema).handler(async({data,context})=>{
 const result=await context.supabase.rpc('save_bati_evaluation',{payload:data});if(result.error)throw new Error(result.error.message);return result.data;
});
