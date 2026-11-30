import {createServerFn} from '@tanstack/react-start';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {assessmentSchema,evaluationSchema} from './model';
export const getAssessmentWorkspace=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 async function all<T>(read:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>):Promise<T[]>{
  const rows:T[]=[];
  for(let from=0;;from+=1000){const result=await read(from,from+999);if(result.error)throw new Error(result.error.message);const page=result.data??[];rows.push(...page);if(page.length<1000)return rows;}
 }
 const [assessments,organizations,services,controls,evaluations,assignments,profiles,roles,history]=await Promise.all([
 all((from,to)=>context.supabase.from('assessments').select('*').order('created_at',{ascending:false}).order('id').range(from,to)),
 all((from,to)=>context.supabase.from('organizations').select('*').order('name').order('id').range(from,to)),
 all((from,to)=>context.supabase.from('assessment_services').select('*').order('position').order('id').range(from,to)),
 all((from,to)=>context.supabase.from('controls').select('*').order('position').order('id').range(from,to)),
 all((from,to)=>context.supabase.from('control_assessments').select('*').order('id').range(from,to)),
 all((from,to)=>context.supabase.from('assessment_assignments').select('*').order('id').range(from,to)),
 all((from,to)=>context.supabase.from('profiles').select('*').order('id').range(from,to)),
 all((from,to)=>context.supabase.from('user_roles').select('*').order('id').range(from,to)),
 all((from,to)=>context.supabase.from('assessment_history').select('*').order('created_at',{ascending:false}).order('id').range(from,to))]);
 return {assessments,organizations,services,controls,evaluations,assignments,profiles,roles,history,userId:context.userId};
});
export const manageAssessment=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(assessmentSchema).handler(async({data,context})=>{
 const {data:allowed,error}=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'super_admin'});if(error||!allowed)throw new Error('Administrator access required');
 const result=await context.supabase.rpc('manage_bati_assessment',{payload:data});if(result.error)throw new Error(result.error.message);return {id:result.data};
});
export const saveEvaluation=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(evaluationSchema).handler(async({data,context})=>{
 const result=await context.supabase.rpc('save_bati_evaluation',{payload:data});if(result.error)throw new Error(result.error.message);return result.data;
});
