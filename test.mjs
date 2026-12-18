import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {createHmac} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'

test('signed Olive SMS through a simulated Ollama server',async t=>{
 const calls=[]
 const model=http.createServer(async(req,res)=>{
   let input=''
   for await(const chunk of req)input+=chunk
   calls.push(JSON.parse(input).messages)
   if(calls.at(-1).at(-1).content==='fail')res.statusCode=500
   res.end(JSON.stringify({message:{content:'Table for <6> & friends?'}}))
 }).listen(0,'127.0.0.1')
 await once(model,'listening')
 t.after(()=>model.close())
 const url='https://example.org/sms', From='+12025550101', To='+12025550102'
 const app=spawn(process.execPath,['server.mjs'],{env:{HOST:'127.0.0.1',PORT:'31987',SMS_DB:':memory:',SMS_URL:url,SMS_TESTER:From,PHONE_OLIVE:To,TWILIO_AUTH_TOKEN:'demo',OLLAMA_URL:'http://127.0.0.1:'+model.address().port}})
 t.after(()=>app.kill())
 const base='http://127.0.0.1:31987'
 for(let n=0;n<50;n++){try{await fetch(base+'/config');break}catch{await delay(30)}}
 async function sms(n,Body,from=From,key='demo'){
   const MessageSid='SM'+String(n).padStart(32,'0')
   const signature=createHmac('sha1',key).update(url+'Body'+Body+'From'+from+'MessageSid'+MessageSid+'To'+To).digest('base64')
   const r=await fetch(base+'/sms',{method:'POST',headers:{'X-Twilio-Signature':signature},body:new URLSearchParams({From:from,To,Body,MessageSid})})
   return r.ok?r.text():r.status
 }
 const empty='<Response></Response>'
 assert.equal(await sms(1,'Dinner?',From,'wrong'),403)
 assert.equal(await sms(1,'Dinner?','+12025550103'),empty)
 assert.match(await sms(1,'Dinner?'),/&lt;6&gt; &amp;/)
 assert.equal(await sms(1,'Dinner?'),empty)
 await sms(2,'Brooklyn')
 assert.equal(calls.length,2)
 assert.match(calls[1][0].content,/Olive/)
 assert.equal(calls[1][1].content,'Dinner?')
 assert.equal(await sms(3,'STOP'),empty)
 assert.equal(await sms(4,'START'),empty)
 assert.match(await sms(5,'fail'),/unavailable/)
 assert.equal(calls[2].length,2)
})
