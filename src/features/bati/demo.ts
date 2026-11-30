export const demoOrganizations = [
  {id:'10000000-0000-4000-8000-000000000001',name:'Meridian Commercial Bank',sector:'Banking',country:'Kenya',status:'In progress',progress:78,assessor:'Sarah Mwangi',initials:'MC',score:78.2,activity:'12 minutes ago',is_demo:true},
  {id:'10000000-0000-4000-8000-000000000002',name:'Nexus Payments',sector:'Payment Services',country:'Kenya',status:'Awaiting review',progress:100,assessor:'David Ochieng',initials:'NP',score:85.9,activity:'38 minutes ago',is_demo:true},
  {id:'10000000-0000-4000-8000-000000000003',name:'Horizon Digital Credit',sector:'Digital Credit',country:'Uganda',status:'In progress',progress:54,assessor:'Sarah Mwangi',initials:'HD',score:61.3,activity:'1 hour ago',is_demo:true},
  {id:'10000000-0000-4000-8000-000000000004',name:'Umoja Microfinance',sector:'Microfinance',country:'Tanzania',status:'Pending',progress:0,assessor:'Unassigned',initials:'UM',score:null,activity:'2 hours ago',is_demo:true},
  {id:'10000000-0000-4000-8000-000000000005',name:'Pinnacle FinTech',sector:'FinTech',country:'Rwanda',status:'Completed',progress:100,assessor:'Grace Wanjiku',initials:'PF',score:92.4,activity:'3 hours ago',is_demo:true},
];
export type OrganizationRow = typeof demoOrganizations[number];
export const activityData = [
  {month:'Jun',started:2,completed:0},{month:'Jul',started:3,completed:1},{month:'Aug',started:4,completed:1},{month:'Sep',started:3,completed:2},{month:'Oct',started:5,completed:2},{month:'Nov',started:5,completed:1},
];
export const demoActivities = [
  {title:'Evidence review completed',detail:'Nexus Payments · AI Governance Framework',time:'12 min ago',type:'complete'},
  {title:'Assessment progress updated',detail:'Meridian Commercial Bank · 78% complete',time:'38 min ago',type:'progress'},
  {title:'New organisation onboarded',detail:'Umoja Microfinance · Tanzania',time:'2 hours ago',type:'organization'},
  {title:'Assessment completed',detail:'Pinnacle FinTech · BATI-2026-005',time:'3 hours ago',type:'complete'},
];
