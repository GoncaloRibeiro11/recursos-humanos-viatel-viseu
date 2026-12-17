import {zipSync,strToU8} from 'fflate';
import {createIcons,Download,FolderDown} from 'lucide';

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
