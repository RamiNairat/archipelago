import { LINKS, PROFILE, EDUCATION, ABOUT, PROJECTS, EXPERIENCE, SKILLS, MERIDIAN_PAIRED } from './content.js';
export { LINKS, PROFILE, EDUCATION, ABOUT, PROJECTS, EXPERIENCE, SKILLS, MERIDIAN_PAIRED };
export type DestinationId = 'about' | 'education' | 'projects' | 'experience' | 'skills' | 'contact';
export type Project = typeof PROJECTS[number];
export type ProjectId = 'meridian' | 'archipelago' | 'tracker';
/** Kept for older imports: the essentials, read from the shared content module. */
export const profile = { name: PROFILE.name, email: LINKS.email, linkedin: LINKS.linkedin, github: LINKS.github, resume: LINKS.resume, location: PROFILE.shortLocation, summary: PROFILE.intro };
export const experience = EXPERIENCE;
export const skills = SKILLS;
/** The six sections, which are also the six islands. World coordinates are filled in by world/places.ts
 *  (it needs the island layout, which the portfolio page should not have to download). */
export const destinations: {id: DestinationId; code: string; title: string; name: string; subtitle: string; x: number; z: number; color: string}[] = [
  {id:'about',code:'01',title:'Home base',name:'About me',subtitle:'The person behind the controls',x:0,z:40,color:'#e9ae64'},
  {id:'education',code:'02',title:'University island',name:'Education',subtitle:'Digital enterprise and statistics',x:-66,z:-7,color:'#e8d4a7'},
  {id:'projects',code:'03',title:'Project airspace',name:'Projects',subtitle:'Three case studies, built and measured',x:61,z:-38,color:'#dc7f60'},
  {id:'experience',code:'04',title:'Career coast',name:'Experience',subtitle:'From storefronts to digital strategy',x:66,z:47,color:'#aac6ba'},
  {id:'skills',code:'05',title:'Engineering hangar',name:'Skills',subtitle:'The tools in my toolkit',x:0,z:-68,color:'#b8c3d5'},
  {id:'contact',code:'06',title:'Lighthouse point',name:'Contact',subtitle:'Where the next journey begins',x:-68,z:65,color:'#f2c978'},
];
/** A real URL, or null when the thing is not public: callers draw no button for null. */
export const repoUrl=(p:Project)=>p.links.repo?(LINKS.repos as Record<string,string|null>)[p.links.repo]??null:null;
export const demoUrl=(p:Project)=>p.links.demo?(LINKS.demos as Record<string,string|null>)[p.links.demo]??null:null;
