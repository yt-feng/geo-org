// A link locates a report. Access always comes from the active session.
export function routeFor(search,projects){
  const args=new URLSearchParams(search);
  const id=args.get('report');
  if(!id)return null;
  const project=projects.find(p=>p.id===id);
  if(!project)return {unavailable:true};
  const platform=args.get('platform'),from=args.get('from'),to=args.get('to');
  const valid=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  return {id,platform:project.platforms.includes(platform)?platform:'',...(valid(from)&&valid(to)&&from<=to?{from,to}:{})};
}
export function reportLink(state){
  const args=new URLSearchParams({report:state.id,from:state.from,to:state.to});
  if(state.platform)args.set('platform',state.platform);
  return '?'+args;
}
