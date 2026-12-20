// Exercise the pinned booking, promotion and coach transitions with inert ports.
const test = require('node:test')
const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const ts = require('typescript')
const transpile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText
const read = f => readFileSync(require('node:path').join(__dirname, '..', 'features', 'keystone', f+'.ts'),'utf8')
const src = f => read('mutations/'+f)
const cap=src('classCapacity'),life=src('gymLifecycle')
const dep=f=>read((f==='gymLifecyclePolicy'?'mutations/':'lib/')+f)
const cut=(s,a,b)=>{let i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i);return s.slice(i,j)}
const code=transpile([
 dep('prisma-result'),dep('operational-policy'),cut(dep('gymLifecyclePolicy'),'export function normalizeAttendanceOutcome','export function normalizeCheckInMethod'),
 cut(cap,'export async function lockTransactionKey','function boundedCapacity'),
 cut(cap,'export async function createCapacityControlledBookingInTransaction','export async function fillReleasedSeats'),
 cut(cap,'export async function promoteCapacityControlledWaitlistBookingInTransaction','export async function assertNoMemberServiceConflict'),
 cut(life,'function assertActorOrganization','function assertOwnerOrOperator'),
 cut(life,'async function loadStaffAttendanceBooking','const STALE_OPEN_VISIT_MS')
].join('\n').replace(/^import .*$/gm,'').replace(/^export /gm,''))
function setup({closed='B',site=null,schedule='A',coach='coach',org='O',cancelled=false}={}){
 const writes=[]
 const member={id:'V',organizationId:'O',status:'active',user:{id:'U'}}
 const instance={id:'I',classScheduleId:'S',organizationId:'O',isCancelled:cancelled,date:new Date('2099-01-01'),locationId:site,location:site?{id:site,isActive:true}:null,
 classSchedule:{id:'S',isActive:true,locationId:schedule,location:schedule?{id:schedule,isActive:true}:null,instructor:{isActive:true,user:{id:'coach'}}}}
 const booking={id:'B',organizationId:'O',member,memberId:'V',status:'confirmed',classInstance:instance,serviceSnapshot:{credit:{basis:'drop_in_paid'}}}
 let attendance
 const db={$transaction:cb=>cb(db),$executeRaw:()=>1,$queryRaw:()=>[],
 operationsCase:{findFirst:({where})=>!where.OR||where.OR.some(c=>c.locationId===closed)?{}:null},participationPolicy:{findFirst:()=>null},
 member:{findFirst:()=>member},membership:{findFirst:()=>({id:'m'})},
 classInstance:{findFirst:({include})=>({...instance,classSchedule:{...instance.classSchedule,locationId:include.classSchedule.select.locationId?schedule:undefined}})},
 classBooking:{findFirst:({where})=>where.id?booking:null,count:()=>0,findMany:({include})=>include?[booking]:[],
 update:({data})=>writes.push(data.status??data.eligibilityReviewReason),create:({data})=>{writes.push(data.serviceSnapshot.locationId);return booking}},
 attendanceRecord:{findFirst:()=>attendance,create:({data})=>{writes.push('created');return attendance={id:'R',...data}},update:({data})=>{writes.push('updated');return Object.assign(attendance,data)},deleteMany:()=>{const count=Number(!!attendance);attendance=null;return {count}}}}
 const noop=()=>{}
 const deps={assertNoPendingMembershipFreeze:noop,assertInstructorQualifications:noop,assertNoMemberServiceConflict:noop,ensureMonthlyCreditGrant:()=>({remaining:1}),debitBookingCredit:()=>writes.push('debit'),enqueueOperationalNotice:noop,lockActiveOrganization:noop,fillReleasedSeats:noop}
 const [book,promote,mark,undo]=Function(...Object.keys(deps),code+'\nreturn [createCapacityControlledBookingInTransaction,promoteCapacityControlledWaitlistBookingInTransaction,markCapacityControlledAttendance,undoCapacityControlledAttendance]')(...Object.values(deps))
 const actor={isInstructor:true,organizationId:org,userId:coach}
 return {writes,book:()=>book(db,{classInstanceId:'I',memberId:'V',actorOrganizationId:'O',actorUserId:'U',dropIn:{paymentSessionId:'L',amount:2500,currencyCode:'USD'}}),
 promote:()=>promote(db,'I','O'),mark:(outcome='attended')=>{instance.date=new Date('2025-01-01');return mark(db,{bookingId:'B',actor,outcome})},undo:()=>undo(db,{bookingId:'B',actor})}
}
for(const [name,o,allowed] of [['other site',{},true],['own site',{closed:'A'},false],['all sites',{closed:''},false],['unsited',{schedule:null},false],['override',{site:'C',closed:'A'},true],['override closed',{site:'B'},false]]){
 test(name+' booking',async()=>{const x=setup(o);if(allowed){assert.equal((await x.book()).status,'confirmed');assert.deepEqual(x.writes,[o.site??'A'])}else{await assert.rejects(x.book(),/closure/);assert.deepEqual(x.writes,[])}})
 test(name+' promotion',async()=>{const x=setup(o);assert.equal((await x.promote()).promoted,allowed);if(allowed)assert.deepEqual(x.writes,['confirmed','debit']);else assert.match(x.writes[0],/closure/)})
 test(name+' coach',async()=>{const x=setup(o);if(allowed){await x.mark();await x.mark('late');assert.deepEqual(x.writes,['created','updated']);assert.equal((await x.undo()).removed,1);assert.equal((await x.undo()).removed,0)}else{await assert.rejects(x.mark(),/closure/);assert.deepEqual(x.writes,[])}})
}
for(const [o,re] of [[{coach:'other'},/permission/],[{org:'other'},/organization/],[{cancelled:true},/cancelled/]])test(JSON.stringify(o),async()=>{const x=setup(o);await assert.rejects(x.mark(),re);await assert.rejects(x.undo(),re);assert.deepEqual(x.writes,[])})
