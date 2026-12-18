# minibots

Run with Node 24+ on Linux. No npm dependencies.

    node server.mjs

Visit http://127.0.0.1:3000 for scripted mode. For self-hosted inference, install Ollama and start its service on the same machine, then run

    ollama pull qwen2.5:7b
    OLLAMA_URL=http://127.0.0.1:11434 MODEL=qwen2.5:7b node server.mjs

Keep Ollama private. Put Node behind HTTPS with authentication and request limits before exposing chat. The browser chat has no account system or database. Each chat sends up to 11 messages to the configured model. Closing the profile clears the conversation on reopening. No external lookup, booking or calendar tools are connected.

Set PHONE_SCOUT, PHONE_OLIVE and so on to owned E.164 numbers in the server environment to include them in public vCards and enable sms links. This only opens the phone composer. For Olive replies see below.

For a static scripted demo serve dist as your web root. For full functionality serve the Node app at the domain root. Edit dist/minibots.json to change names, roles, colors, personality prompts and sample exchanges in that order.

## Olive private SMS pilot

Run node --test test.mjs locally with Node 24. This uses fake phone numbers and a fake model. No carrier calls.

1. On the server copy .env.example to .env and chmod 600 .env. Fill in the Twilio SMS number as PHONE_OLIVE and one consenting test handset as SMS_TESTER (both E.164). Use the owning account's Auth Token. Set SMS_URL to the exact public HTTPS webhook URL without query parameters or redirects. Keep .env private.
2. Start Ollama with the model above, then run node --env-file=.env server.mjs under a dedicated user in a writable private directory. Use a single process. Keep the model warm for the 9-second reply deadline. Expose only the webhook publicly. Example Caddyfile for a domain pointing to the server with ports 80 and 443 open:

       sms.example.org {
           reverse_proxy /sms 127.0.0.1:3000
           respond 404
       }

3. Configure the Twilio Messaging Service for inbound POST to SMS_URL. Enable Advanced Opt-Out with STOP, START and HELP handling and provider replies. The app relies on Twilio for consent blocking. Complete required sender registration before testing. Carrier fees apply.
4. From the tester phone text Olive “Dinner for four in Brooklyn?” then follow up with a budget. Check Twilio delivery logs. No group MMS, live availability or booking integration.

The process keeps five exchanges in memory, ignored after 30 minutes of inactivity and lost on restart. SQLite stores message IDs for duplicate suppression for 24 hours, pruned on incoming traffic. Twilio may retain message content. Concurrent messages get a busy response. Failed or interrupted deliveries are not retried by the app.
