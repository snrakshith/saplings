import {sql} from 'drizzle-orm';
export async function lockOrganization(tx:any,org:string){
 await tx.execute(sql`select id from organizations where id=${org} for update`);
}
export async function guardDomainMutation(tx:any,org:string,resource:string,id:string|null,data:Record<string,unknown>,status:string){
 if(resource==='demo_requests'||resource==='workforce_shifts'||resource==='time_entries'||resource==='timesheets'){
  const field=resource==='demo_requests'?'presenterId':'employeeId';
  const tables:Record<string,string>={demo_requests:'demo_requests',workforce_shifts:'workforce_shifts',time_entries:'time_entries',timesheets:'timesheets'};
  const table=sql.identifier(tables[resource]);
  const result=await tx.execute(sql`select id from ${table} where organization_id=${org} and (${id}::uuid is null or id<>${id}::uuid) and status not in ('cancelled','rejected') and data->>${field}=${data[field]} and (data->>'startAt')::timestamptz < ${data.endAt}::timestamptz and (data->>'endAt')::timestamptz > ${data.startAt}::timestamptz limit 1`);
  if(!['cancelled','rejected'].includes(status)&&result.rows.length)throw Error('overlapping schedule');
 }
 if(resource==='workforce_shifts'&&!['cancelled','rejected'].includes(status)){
 const employee=await tx.execute(sql`select id from employees where organization_id=${org} and id=${data.employeeId} and status='active'`);
 if(!employee.rows.length)throw Error('active employee required');
 // Conservative UTC calendar-day leave boundary; explicit availability must cover the entire shift.
 const leave=await tx.execute(sql`select id from leave_requests where organization_id=${org} and employee_id=${data.employeeId} and status in ('approved','completed') and start_date::date <= ((${data.endAt}::timestamptz-interval '1 millisecond') at time zone 'UTC')::date and end_date::date >= (${data.startAt}::timestamptz at time zone 'UTC')::date limit 1`);
 if(leave.rows.length)throw Error('approved leave conflicts with shift');
 const availability=await tx.execute(sql`select id from workforce_availability where organization_id=${org} and status='active' and data->>'employeeId'=${data.employeeId} and (data->>'startAt')::timestamptz<=${data.startAt}::timestamptz and (data->>'endAt')::timestamptz>=${data.endAt}::timestamptz limit 1`);
 if(!availability.rows.length)throw Error('explicit employee availability required');
 }
 if(resource==='demo_requests'){
  const result=await tx.execute(sql`select id from users where organization_id=${org} and id=${data.presenterId} and not disabled`);if(!result.rows.length)throw Error('invalid presenter');
 }
 if(resource==='time_entries'){
  const result=await tx.execute(sql`select id from workforce_shifts where organization_id=${org} and id=${data.shiftId} and status in ('approved','completed') and data->>'employeeId'=${data.employeeId} and (data->>'startAt')::timestamptz<=${data.startAt}::timestamptz and (data->>'endAt')::timestamptz>=${data.endAt}::timestamptz`);if(!result.rows.length)throw Error('time must match an approved shift');
 }
 if(resource==='timesheets'&&['approved','completed'].includes(status)){
 const entries=await tx.execute(sql`select coalesce(sum(extract(epoch from ((e.data->>'endAt')::timestamptz-(e.data->>'startAt')::timestamptz))/60-(e.data->>'breakMinutes')::int),0) minutes,count(*)::int count from time_entries e join workforce_shifts s on s.organization_id=e.organization_id and s.id::text=e.data->>'shiftId' where e.organization_id=${org} and e.status='completed' and e.data->>'employeeId'=${data.employeeId} and coalesce(s.data->>'projectId','')=${data.projectId??''} and (e.data->>'startAt')::timestamptz >= ${data.startAt}::timestamptz and (e.data->>'endAt')::timestamptz <= ${data.endAt}::timestamptz`);
 if(!entries.rows[0].count||Number(entries.rows[0].minutes)!==data.minutes)throw Error('timesheet must match completed time entries');
 }
 if(resource==='leave_requests'&&status==='approved'){
  const start=String(data.startDate),end=String(data.endDate),year=start.slice(0,4);
  if(end.slice(0,4)!==year)throw Error('split requests across years');
  const result=await tx.execute(sql`select data from leave_policies where organization_id=${org} and status='active' and data->>'leaveType'=${data.leaveType} limit 2`);
  if(result.rows.length!==1)throw Error('exactly one active leave policy required');
  const shifts=await tx.execute(sql`select id from workforce_shifts where organization_id=${org} and status in ('approved','completed') and data->>'employeeId'=${data.employeeId} and ((data->>'startAt')::timestamptz at time zone 'UTC')::date<=${end}::date and (((data->>'endAt')::timestamptz-interval '1 millisecond') at time zone 'UTC')::date>=${start}::date limit 1`);
  if(shifts.rows.length)throw Error('resolve approved shift conflict before leave approval');
  const used=await tx.execute(sql`select start_date,end_date from leave_requests where organization_id=${org} and employee_id=${data.employeeId} and status in ('approved','completed') and id<>${id}::uuid and metadata->'data'->>'leaveType'=${data.leaveType} and start_date >= ${year+'-01-01'} and start_date <= ${year+'-12-31'}`);
  const days=(s:string,e:string)=>Math.round((Date.parse(e)-Date.parse(s))/86400000)+1;
  if(used.rows.some((v:any)=>v.start_date<=end&&v.end_date>=start))throw Error('overlapping leave');
  if(used.rows.reduce((n:number,v:any)=>n+days(v.start_date,v.end_date),0)+days(start,end)>Number(result.rows[0].data.annualDays))throw Error('leave entitlement exceeded');
 }
}
