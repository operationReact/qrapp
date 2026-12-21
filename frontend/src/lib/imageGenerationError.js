// Only disclose provider diagnostics which are intentionally sanitized by the API.
export function imageGenerationError(err) {
  const status=err?.response?.status;
  const body=err?.response?.data;
  const msg=typeof body==="string"?body:typeof body?.message==="string"?body.message:"";
  if(status===409)return "This item belongs to an active or paused batch. Open Image studio to test one image, resume, or cancel pending work before manual generation.";
  if(status===429){
    const retry=Number(err?.response?.headers?.["retry-after"]);
    return "Image generation is busy. "+(Number.isFinite(retry)&&retry>0?"Try again in "+Math.ceil(retry)+" seconds.":"Wait before retrying.");
  }
  if(/^OpenAI HTTP \d{3} · /.test(msg)) return msg.slice(0,400);
  if(/^Generated (?:category )?image (?:rejected|was rejected|has an unsupported format)/.test(msg))return msg.slice(0,240);
  if(status===504||err?.code==="ECONNABORTED")return "Generation timed out. Check Image studio or refresh before retrying; an image request may have been charged.";
  if(status===401||status===403)return "Your session or role does not allow image generation. Sign in again or contact an administrator.";
  if(!status)return "Connection lost. Check your network and image progress before retrying.";
  return "Image generation could not finish (HTTP "+status+"). Check Image studio or contact an administrator before retrying.";
}
