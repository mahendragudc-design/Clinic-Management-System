export async function downloadClinicalPdf(clinic:string,title:string,lines:string[],filename:string,mode:'download'|'view'|'print'='download',logo?:string){
  const preview=mode==='download'?null:window.open('about:blank','_blank');
  if(preview)preview.opener=null;
  const {jsPDF}=await import('jspdf');
  const document=new jsPDF({format:'a4',unit:'mm'});
  document.setFillColor(11,43,62);document.rect(0,0,210,35,'F');
  document.setFillColor(0,149,149);document.rect(0,35,210,2,'F');
  if(logo)document.addImage(logo,'PNG',169,5,24,24,undefined,'FAST');
  let y=18;
  document.setTextColor(255,255,255);document.setFontSize(19);document.text(clinic,15,y);
  y+=12;document.setFontSize(15);document.text(title,15,y);y=50;document.setTextColor(10,45,67);document.setFontSize(11);
  for(const line of lines){
    for(const text of document.splitTextToSize(line.replaceAll('₹','INR '),178)){
      if(y>275){document.addPage();y=20;}
      document.text(text,15,y);y+=6;
    }
    y+=2;
  }
  const pageCount=document.getNumberOfPages();for(let n=1;n<=pageCount;n++){document.setPage(n);document.setDrawColor(210,226,228);document.line(15,280,195,280);document.setFontSize(9);document.text(title,15,287);document.text(n+' / '+pageCount,190,287,{align:'right'});}
  document.setProperties({title:title+' · '+filename});
  if(mode==='print')document.autoPrint();
  if(preview){const url=URL.createObjectURL(document.output('blob'));preview.location.replace(url);setTimeout(()=>URL.revokeObjectURL(url),180000);}else document.save(filename+'.pdf');
}