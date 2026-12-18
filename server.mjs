import http from 'node:http'
import {readFileSync} from 'node:fs'
const read=name=>readFileSync(new URL('./dist/'+name,import.meta.url))
const minibots=JSON.parse(read('minibots.json'))
const {OLLAMA_URL,MODEL='qwen2.5:7b',PORT=3000,HOST='127.0.0.1'}=process.env
const numbers=minibots.map(([name])=>process.env['PHONE_'+name.toUpperCase()]||'')
if(numbers.some(n=>n&&!/^\+[1-9]\d{7,14}$/.test(n)))throw Error('Use E.164 numbers')
const sms = process.env.SMS_URL ? (await import('./sms.mjs')).oliveWebhook(process.env,
 history=>generate(minibots.findIndex(([name])=>name==='Olive'),history,9000)) : null
http.createServer(async(req,res)=>{
 function send(status,data,type='application/json'){
 res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'})
 res.end(Buffer.isBuffer(data)?data:JSON.stringify(data))}
 try{
 if(req.url==="/sms" && sms)return await sms(req,send)
 if(req.url==='/')return send(200,read('index.html'),'text/html; charset=utf-8')
 if(req.url==='/minibots.json')return send(200,read('minibots.json'))
 if(req.url==='/config')return send(200,{numbers,live:!!OLLAMA_URL})
 if(req.url!='/chat'||!OLLAMA_URL||req.method!=='POST')return send(404,{})
 if(req.headers['content-type']!=='application/json')return send(415,{})
 let body=''
 req.setEncoding('utf8')
 for await(const chunk of req){body+=chunk;if(body.length>24000)return send(413,{})}
 const {id,history}=JSON.parse(body)
 if(!Number.isInteger(id)||!minibots[id]||!Array.isArray(history)||history.length>11||history.length%2!==1||history.some(x=>typeof x!=='string'||x.length>2000))return send(400,{})
 send(200,{reply:await generate(id,history)})
 }catch{send(502,{})}
}).listen(PORT,HOST)

async function generate(id,history,timeout=90000){
 const [name,role,,bio]=minibots[id]
 const messages=[{role:'system',content:'You are '+name+', a '+role+'. '+bio+' Reply in a short friendly text. Keep replies under 320 characters. For restaurants ask about location, party size and budget as needed. No live data or external actions. Never claim to have made bookings or sent messages.'},...history.map((content,i)=>({role:i%2?'assistant':'user',content}))]
 const result=await fetch(OLLAMA_URL+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:MODEL,messages,stream:false,options:{num_predict:220}}),signal:AbortSignal.timeout(timeout)})
 if(!result.ok)throw Error()
 return (await result.json()).message.content.slice(0,2000)
}
