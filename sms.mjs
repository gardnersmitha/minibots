import { createHmac, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export function oliveWebhook(env, generate) {
  const { TWILIO_AUTH_TOKEN: token, SMS_URL: url, PHONE_OLIVE: to, SMS_TESTER: tester } = env
  if (!token || !url || !to || !env.OLLAMA_URL || !/^\+[1-9]\d{7,14}$/.test(tester || '') ||
      !/^https:\/\/[^/?#]+\/sms$/.test(url)) throw Error('Check Olive SMS configuration')
  const db = new DatabaseSync(env.SMS_DB || 'olive.sqlite')
  db.exec('CREATE TABLE IF NOT EXISTS seen (sid TEXT PRIMARY KEY, expires INTEGER)')
  const claim = db.prepare('INSERT OR IGNORE INTO seen VALUES (?,?)')
  const prune = db.prepare('DELETE FROM seen WHERE expires < ?')
  let history = [], expires = 0, busy = false, epoch = 0
  return async (req, send) => {
    if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded')
      return send(415,{})
    let raw = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 32000) return send(413,{})
    }
    const params = new URLSearchParams(raw)
    const fields = Object.fromEntries(params)
    if (Object.keys(fields).length !== params.size) return send(400,{})
    const signed = url + Object.keys(fields).sort().map(k => k + fields[k]).join('')
    const expected = createHmac('sha1', token).update(signed).digest()
    const actual = Buffer.from(req.headers['x-twilio-signature'] || '', 'base64')
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return send(403,{})
    function respond(text='') {
      const safe = text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
      send(200, Buffer.from('<Response>' + (safe ? '<Message>'+safe+'</Message>' : '') + '</Response>'), 'text/xml; charset=utf-8')
    }
    const {From, To, MessageSid, Body} = fields
    if (From !== tester || To !== to || !/^SM[0-9a-f]{32}$/i.test(MessageSid)) return respond()
    prune.run(Date.now())
    if (!claim.run(MessageSid, Date.now()+86400000).changes) return respond()
    const body = Body?.trim()
    if (fields.OptOutType || /^(stop|stopall|cancel|end|quit|unsubscribe|revoke|optout|start|yes|unstop|help|info)$/i.test(body)) {
      epoch++
      history = []
      return respond()
    }
    if (!body) return respond()
    if (busy) return respond('Still working on your last text. Please resend in a moment.')
    if (Date.now() >= expires) history = []
    const current = epoch
    busy = true
    try {
      const turns = [...history, body.slice(0,1600)]
      const reply = (await generate(turns)).trim().slice(0,480)
      if (current !== epoch) return respond()
      if (!reply) throw Error()
      history = [...turns,reply].slice(-10)
      expires = Date.now()+1800000
      respond(reply)
    } catch {
      respond(current === epoch ? 'Olive is unavailable right now. Please try again later.' : '')
    } finally { busy = false }
  }
}
