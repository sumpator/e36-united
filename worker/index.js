import {purgePasses} from './auth/registration.js';
import {syncFio} from './domains/fio.js';
import { createRequestContext } from "./context.js";
import { optionsResponse } from "./http/cors.js";
import { json } from "./http/responses.js";
import { routeRequest } from "./router.js";
import {deliverTransactionalEmails} from './domains/mailing/transactional.js';

export default {
  async scheduled(event,env,ctx){
    if(new Date(event.scheduledTime).getUTCMinutes()===0)ctx.waitUntil(purgePasses(env).run().catch(()=>console.error('Registration cleanup unavailable')));
    if(env.FIO_READ_TOKEN && new Date(event.scheduledTime).getUTCMinutes()%10===0)ctx.waitUntil(syncFio(env).catch(()=>console.error('Fio sync unavailable')));
    ctx.waitUntil(deliverTransactionalEmails(env).catch(()=>console.error('Transactional queue unavailable')))},
  async fetch(request, env, ctx) {
    const context = createRequestContext(request, env);

    if (request.method === "OPTIONS") {
      return optionsResponse(context.origin);
    }

    try {
      const response=await routeRequest({...context,ctx});
      if(ctx&&env.SMTP2GO_TRANSACTIONAL_API_KEY&&!['/api/registration-check','/api/mailing/smtp2go-webhook','/api/admin/mailing/assistant','/api/admin/fio'].includes(context.url.pathname)&&!/^\/api\/(?:admin\/)?private-polls(?:\/|$)/.test(context.url.pathname)&&request.method!=='GET'&&response.ok)ctx.waitUntil(deliverTransactionalEmails(env).catch(()=>console.error('Transactional queue unavailable')));
      return response;
    } catch (error) {
      console.error("Worker error:", error);
      return json({ ok: false, error: "Internal server error" }, 500, context.origin);
    }
  },
};
