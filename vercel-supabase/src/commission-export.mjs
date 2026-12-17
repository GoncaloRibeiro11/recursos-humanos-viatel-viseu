import {zipSync,strToU8} from 'fflate';
import {createIcons,Download,FolderDown} from 'lucide';
import {createMimeMessage} from 'mimetext/browser';

export function drawIcons(){
  createIcons({icons:{Download,FolderDown},attrs:{'stroke-width':1.7,'aria-hidden':'true'}});
}

export function archive(reports,makeDocument){
  const files=Object.create(null);
  if(!reports.length)throw Error('Empty export.');
  for(const report of reports){
    if(!/^[a-zA-Z0-9_/-]+\.html$/.test(report.path)||report.path.startsWith('/')||Object.hasOwn(files,report.path))throw Error('Invalid export filename.');
    files[report.path]=strToU8(makeDocument(report.history));
  }
  return zipSync(files,{level:6});
}

export function emailSubject(name,now=new Date()){
  const month=new Intl.DateTimeFormat('pt-PT',{month:'long',year:'numeric',timeZone:'Europe/Lisbon'}).format(now).replace(' de ',' ');
  return 'Mapa de Pagamentos - '+month[0].toUpperCase()+month.slice(1)+' - '+String(name).replace(/[\r\n]/g,' ').slice(0,120);
}
const validEmail=value=>typeof value==='string'&&value.length<=254&&/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(value);
function base64(bytes){
  const chunks=[];for(let i=0;i<bytes.length;i+=32768)chunks.push(String.fromCharCode(...bytes.subarray(i,i+32768)));
  return btoa(chunks.join('')).match(/.{1,76}/g)?.join('\r\n')||'';
}
export function emailDraft({from,to,subject,body,attachment}){
  if(!validEmail(from)||!validEmail(to))throw Error('Indica emails validos para remetente e destinatario.');
  if(typeof subject!=='string'||!subject.trim()||subject.length>250||/[\r\n]/.test(subject))throw Error('Assunto invalido.');
  if(!/^[a-zA-Z0-9_-]+\.(?:html|zip)$/.test(attachment?.name)||!['text/html','application/zip'].includes(attachment.type))throw Error('Anexo invalido.');
  const msg=createMimeMessage();msg.setSender(from);msg.setRecipient(to);msg.setSubject(subject);msg.setHeader('X-Unsent','1');
  msg.addMessage({contentType:'text/plain',encoding:'base64',data:base64(strToU8(body))});
  msg.addAttachment({filename:attachment.name,contentType:attachment.type,encoding:'base64',data:base64(typeof attachment.data==='string'?strToU8(attachment.data):attachment.data)});
  return msg.asRaw();
}
