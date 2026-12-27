// سرور وب‌سایت آسانسور عرفان؛ فرم درخواست‌ها و پنل مدیریت.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = __dirname;
function loadEnv(){try{for(const line of fs.readFileSync(path.join(root,'.env'),'utf8').split(/\r?\n/)){const m=line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'')}}catch{}}
loadEnv();
const PORT=Number(process.env.PORT||3000);
const dataDir=path.join(root,'data'), requestsFile=path.join(dataDir,'requests.json');
fs.mkdirSync(dataDir,{recursive:true});
if(!fs.existsSync(requestsFile))fs.writeFileSync(requestsFile,'[]','utf8');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8','.ico':'image/x-icon'};
const hits=new Map();
function limited(key,max=20){const now=Date.now(),a=(hits.get(key)||[]).filter(t=>now-t<60000);if(a.length>=max)return true;a.push(now);hits.set(key,a);return false;}
function json(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj));}
async function readBody(req,limit=12000){let s='';for await(const chunk of req){s+=chunk;if(s.length>limit)throw new Error('درخواست بیش از حد بزرگ است');}return JSON.parse(s||'{}');}
function readRequests(){try{return JSON.parse(fs.readFileSync(requestsFile,'utf8'));}catch{return [];}}
function writeRequests(items){const tmp=requestsFile+'.tmp';fs.writeFileSync(tmp,JSON.stringify(items,null,2),'utf8');fs.renameSync(tmp,requestsFile);}
function authorized(req){const expected=process.env.ADMIN_PASSWORD;if(!expected)return false;const h=req.headers.authorization||'';if(!h.startsWith('Basic '))return false;let decoded='';try{decoded=Buffer.from(h.slice(6),'base64').toString('utf8');}catch{return false;}const pass=decoded.slice(decoded.indexOf(':')+1);const a=Buffer.from(pass),b=Buffer.from(expected);return a.length===b.length&&crypto.timingSafeEqual(a,b);}
function requireAdmin(req,res){if(authorized(req))return true;res.writeHead(401,{'WWW-Authenticate':'Basic realm="Erfan Admin", charset="UTF-8"','Cache-Control':'no-store'});res.end('برای ورود به پنل مدیریت، نام کاربری admin و رمز عبور تعریف‌شده در تنظیمات را وارد کنید.');return false;}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 // ثبت واقعی درخواست خدمات
 if(req.method==='POST'&&url.pathname==='/api/requests'){
  const ip=req.socket.remoteAddress||'unknown';if(limited('form:'+ip,5))return json(res,429,{error:'تعداد درخواست‌ها زیاد است. یک دقیقه دیگر تلاش کنید.'});
  try{
   const b=await readBody(req,10000);if(b.website)return json(res,200,{ok:true}); // فیلد تله ضدربات
   const name=String(b.name||'').trim(),phone=String(b.phone||'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\s-]/g,''),service=String(b.service||'').trim(),description=String(b.description||'').trim();
   if(name.length<2||name.length>80)return json(res,400,{error:'نام و نام خانوادگی را درست وارد کنید.'});
   if(!/^(\+98|0)?9\d{9}$/.test(phone))return json(res,400,{error:'شماره موبایل معتبر وارد کنید.'});
   if(!['طراحی و مشاوره','فروش و نصب','تعمیرات','سرویس و نگهداری','سایر'].includes(service))return json(res,400,{error:'لطفاً نوع خدمت را انتخاب کنید.'});
   if(description.length>2000)return json(res,400,{error:'توضیحات بیش از حد طولانی است.'});
   const items=readRequests();const item={id:crypto.randomUUID(),name,phone,service,description,createdAt:new Date().toISOString(),status:'جدید'};items.unshift(item);writeRequests(items.slice(0,5000));
   return json(res,201,{ok:true,message:'درخواست شما با موفقیت ثبت شد. برای پیگیری می‌توانید با شرکت تماس بگیرید.',id:item.id});
  }catch(e){return json(res,400,{error:e.message||'اطلاعات فرم قابل پردازش نیست.'});}
 }
 // مسیرهای مدیریت؛ نیازمند رمز ADMIN_PASSWORD
 if(url.pathname==='/admin'||url.pathname==='/admin.html'||url.pathname.startsWith('/api/admin/')){
  if(!requireAdmin(req,res))return;
  if(req.method==='GET'&&url.pathname==='/api/admin/requests')return json(res,200,{requests:readRequests()});
  if(req.method==='POST'&&url.pathname==='/api/admin/status'){
   try{const b=await readBody(req,3000),items=readRequests(),item=items.find(x=>x.id===b.id);if(!item)return json(res,404,{error:'درخواست پیدا نشد.'});if(!['جدید','در حال پیگیری','انجام شد','رد شد'].includes(b.status))return json(res,400,{error:'وضعیت نامعتبر است.'});item.status=b.status;writeRequests(items);return json(res,200,{ok:true});}catch(e){return json(res,400,{error:e.message});}
  }
  if(url.pathname==='/admin'||url.pathname==='/admin.html'){
   const file=path.join(root,'admin.html');return fs.readFile(file,(e,buf)=>{if(e){res.writeHead(404);return res.end('Not Found');}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(buf);});
  }
  return json(res,404,{error:'مسیر مدیریت پیدا نشد.'});
 }
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);return res.end('Method Not Allowed');}
 let pathname=decodeURIComponent(url.pathname);
 if(pathname==='/' )pathname='/index.html';
 if(pathname.split('/').some(part=>part.startsWith('.')) || pathname==='/data' || pathname.startsWith('/data/')){
   res.writeHead(404);return res.end('Not Found');
 }
 const file=path.resolve(root,'.'+pathname);if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end('Forbidden');}
 fs.readFile(file,(err,buf)=>{if(err){res.writeHead(404);return res.end('Not Found');}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(req.method==='HEAD'?undefined:buf);});
});
server.listen(PORT,'127.0.0.1',()=>console.log(`Erfan Elevator website running on http://localhost:${PORT}`));
