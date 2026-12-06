// Local vector artwork: lightweight, original, representative (not product photos).
// No remote assets or inferred diet/ingredient/portion claims.
const ellipse=(x,y,rx,ry,fill,extra="")=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+fill+'" '+extra+'/>';
const path=(d,fill,extra="")=>'<path d="'+d+'" fill="'+fill+'" '+extra+'/>';
const rect=(x,y,w,h,r,fill,extra="")=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" '+extra+'/>';
const circle=(x,y,r,f)=>ellipse(x,y,r,r,f);
const stroke=(d,c,w=2)=>path(d,"none",'stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"');
const group=(s,t)=>'<g transform="'+t+'">'+s+'</g>';
const bread=(x,y,scale=1)=>group(path("M-43 13Q-48-11-30-22Q-14-40 13-33Q44-27 46 2L43 14Q0 29-43 13Z","url(#bread)",'stroke="#a9632d" stroke-width="1.5"')+path("M-34-5Q-22-27 0-26Q25-28 35-12Q11-20-9-15Z","#ffdf92",'opacity=".7"')+stroke("M-26 0Q-14-8-4-7M8-10Q21-12 30-5","#b66b2e",1.2),"translate("+x+" "+y+") scale("+scale+")");
const roundBun=(x,y,r,cut=false)=>group(ellipse(0,7,r,r*.58,"#9b4c23")+ellipse(0,0,r,r*.7,"url(#bread)")+(cut?path("M-35 3Q0 18 35 3L31 12Q0 24-31 12Z","#fff0ce"):stroke("M-25-8Q0-24 25-8","#fce1a0",3))+stroke("M-26 15Q0 25 26 15","#9a4820",1.6),"translate("+x+" "+y+") scale("+r/40+")");
const bowl=(x=120,y=78,color="url(#bowl)")=>ellipse(x,y+32,51,9,"#70523b",'opacity=".16"')+path("M"+(x-56)+" "+y+"Q"+(x-49)+" "+(y+38)+" "+x+" "+(y+42)+"Q"+(x+49)+" "+(y+38)+" "+(x+56)+" "+y+"Z",color)+ellipse(x,y,57,20,"#fbf0db")+ellipse(x,y+1,49,15,"#c57b35");
const noodles=(x=120,y=72,kind="noodles")=>bowl(x,y)+Array.from({length:13},(_,i)=>{const a=x-38+(i%7)*11,b=y-7+Math.floor(i/7)*12;return stroke("M"+a+" "+b+"q10-13 19-2t-2 10t-13-3",kind==="pasta"?"#e5a143":"#f9cc5e",3.2);}).join("")+circle(x-25,y-6,3,"#a45836")+circle(x+26,y+4,3,"#8a9a54");
const kebab=(x,y,a)=>group(rect(-27,-9,56,18,9,"url(#roast)",'stroke="#7d3b26" stroke-width="1.2"')+Array.from({length:5},(_,i)=>stroke("M"+(-20+i*9)+" -5l4 9","#70371f",1.4)).join("")+stroke("M-20-5h33","#e4a35b",1.1),"translate("+x+" "+y+") rotate("+a+")");
const chapati=(x,y,a=0)=>group(ellipse(0,0,48,31,"url(#flatbread)",'stroke="#b77b40" stroke-width="1.2"')+Array.from({length:13},(_,i)=>ellipse(Math.sin(i*2.4)*34,Math.cos(i*3.6)*19,1.4+i%3,1.1+i%2,"#ae632d",'opacity=".5"')).join(""),"translate("+x+" "+y+") rotate("+a+")");
const dip=(x,y,r=19)=>ellipse(x,y+4,r,r*.7,"#b79a7e")+ellipse(x,y,r,r*.7,"#fff1d6")+ellipse(x,y,r-4,(r-4)*.67,"#c77a32")+stroke("M"+(x-6)+" "+y+"q6-5 12 0","#ecb46a",1.2);
const crumb=(x,y,r=3)=>circle(x,y,r,"#d09040");
const fried=(x,y,a=0,s=1)=>group(path("M-23 0L-20-11-10-17 0-14 12-19 22-9 27 3 17 16 4 19-9 14-20 13Z","url(#bread)",'stroke="#9b552b" stroke-width="1.1"')+Array.from({length:8},(_,i)=>crumb(Math.sin(i*2.1)*16,Math.cos(i*2.6)*11,1.4+i%2)).join(""),"translate("+x+" "+y+") rotate("+a+") scale("+s+")");
const ring=(x,y,r)=>ellipse(x,y,r,r*.65,"url(#bread)",'stroke="#a65d25" stroke-width="2"')+ellipse(x,y,r*.49,r*.29,"#e6d2b7")+stroke("M"+(x-r*.8)+" "+(y-2)+"q"+r*.8+" "+(-r*.6)+" "+r*1.6+" 0","#ffe0a2",2);
const art={
 "cream-bun":roundBun(97,73,43,true)+roundBun(146,93,36,true),
 "dil-kish":bread(96,74,.9)+group(path("M-32-13Q-3-23 28-10L35 10Q0 24-33 9Z","#ba7139")+path("M-32-13Q0-22 28-10L27-2Q0-9-31-4Z","#f4cf8d")+stroke("M-23 6Q0 16 25 4","#f2bf72",2),"translate(151 88) rotate(-14)"),
 "dil-pasand":roundBun(104,77,43)+group(path("M-36 5Q-30-26 0-28Q32-27 37 5L0 24Z","url(#flatbread)") +path("M-36 5L0 24 37 5 0-6Z","#b86b36")+stroke("M-25 6L0 17 26 5","#f0c78c",3),"translate(153 91) rotate(8)"),
 "kebab":kebab(91,58,-17)+kebab(139,67,-17)+kebab(99,91,-17)+kebab(147,99,-17),
 "chapathi":chapati(96,86,-10)+chapati(93,67,12)+dip(164,61,26),
 "thali":ellipse(120,76,81,48,"#d1b7a0")+ellipse(120,73,76,44,"#fff4e2")+chapati(91,81,-15)+dip(151,49,24)+dip(164,93,22)+ellipse(119,102,16,11,"#f6e8ce"),
 "noodles":noodles(),"pasta":noodles(120,72,"pasta"),
 "pakoda":fried(85,66,-10)+fried(124,59,25)+fried(151,81,-10)+fried(106,98,20)+dip(165,108,15),
 "bajji":group(path("M-48-8Q-27-22 12-14Q41-5 43 11Q7 23-35 13Z","url(#bread)",'stroke="#9e602b" stroke-width="1.5"')+stroke("M-46 1q-13-9-11-14","#597143",4)+stroke("M-26-7q26-3 48 6","#ffe1a4",2),"translate(107 64) rotate(-20)")+group(path("M-45-6Q-17-22 24-11Q43-1 44 10Q8 23-34 13Z","url(#bread)") +stroke("M-43 0q-10-11-12-7","#617e43",4),"translate(132 95) rotate(8)"),
 "pani-puri":Array.from({length:6},(_,i)=>{let x=71+(i%3)*44,y=60+Math.floor(i/3)*37;return ellipse(x,y,23,17,"url(#bread)") +ellipse(x,y-6,8,4,"#a96b30")+stroke("M"+(x-16)+" "+(y-2)+"q9-12 22-7","#f7da9b",2);}).join("")+dip(180,79,17),
 "onion-rings":ring(82,71,25)+ring(132,56,26)+ring(158,92,25)+ring(103,102,24),
 "veggie-fingers":Array.from({length:5},(_,i)=>group(rect(-8,-27,16,54,7,"url(#bread)",'stroke="#9b552b" stroke-width="1"')+stroke("M-4-17v31","#eec575",2),"translate("+(77+i*19)+" "+(78+Math.sin(i)*7)+") rotate("+(i*9-26)+")")).join(""),
 "milkshake":ellipse(120,119,36,8,"#73563a",'opacity=".16"')+path("M87 31L96 111Q120 122 144 111L153 31Z","url(#glass)",'stroke="#cdb99e" stroke-width="1.3"')+ellipse(120,31,33,10,"#f2dbb7")+ellipse(120,30,27,6,"#d2a97c")+stroke("M100 48L105 103","#fff4df",4)+stroke("M129 27L143 6H157","#ab5b45",4),
 "sandwich":group(path("M-48 20L-1-32 48 20Z","#8d572d")+path("M-48 13L-1-39 48 13Z","#e9b266")+path("M-42 9L-1-31 42 9Z","url(#flatbread)") +stroke("M-33 16H33","#86a85d",3)+stroke("M-34 21H34","#f8de91",3),"translate(95 79) rotate(-10)")+group(path("M-42 18L0-27 42 18Z","#a36a39")+path("M-42 12L0-33 42 12Z","url(#flatbread)") +stroke("M-29 18H29","#89a265",3),"translate(145 92) rotate(14)"),
 "cookies":Array.from({length:4},(_,i)=>{let x=82+i*24,y=70+(i%2)*25;return ellipse(x,y+5,25,17,"#63422f")+ellipse(x,y+1,25,17,"#f1e1c5")+ellipse(x,y-3,25,17,"#684331")+ellipse(x,y-3,19,12,"none",'stroke="#95694d" stroke-width="1.3"')+Array.from({length:6},(_,j)=>circle(x+Math.cos(j)*12,y-3+Math.sin(j)*7,1.6,"#a57a59")).join("");}).join(""),
 "beverage":ellipse(120,120,31,7,"#795f45",'opacity=".16"')+rect(94,22,52,96,9,"url(#can)") +ellipse(120,23,25,7,"#d7d7d2")+ellipse(120,23,19,4,"#a3a5a3")+rect(116,20,11,5,2,"#777f80")+path("M94 57Q120 39 146 53L146 78Q121 63 94 80Z","#f9e2c4")+stroke("M103 34v65","#fff2d3",3),
 "rice":bowl()+Array.from({length:29},(_,i)=>ellipse(120+Math.sin(i*2.4)*42,76+Math.cos(i*3.2)*11,5,1.8,i%3===0?"#d99c47":"#f4d69b",'transform="rotate('+(i*29%110)+' '+(120+Math.sin(i*2.4)*42)+' '+(76+Math.cos(i*3.2)*11)+')"')).join(""),
 "dosa":group(path("M-59 0Q-42-19 54-12L61 15Q-30 26-59 0Z","url(#flatbread)",'stroke="#b47a3e" stroke-width="1.3"')+stroke("M-47 2Q0-6 49 0","#f9d491",3),"translate(111 70) rotate(-12)")+dip(174,104,20),
 "idli":ellipse(91,66,32,22,"#ead6b9")+ellipse(91,61,32,21,"#fff1dc")+ellipse(134,83,33,23,"#e2cfb3")+ellipse(134,77,33,22,"#fff4e2")+dip(170,52,22),
 "oats":bowl()+ellipse(120,79,47,14,"#d9bc8c")+Array.from({length:24},(_,i)=>ellipse(120+Math.sin(i*3)*40,77+Math.cos(i*5)*11,3,1.4,"#f6ddb1")).join("")
};
export function artworkDataUri(key) {
  if (!Object.hasOwn(art,key)) return null;
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><defs><linearGradient id="bread" x2=".25" y2="1"><stop stop-color="#ffe1a2"/><stop offset=".5" stop-color="#d99b51"/><stop offset="1" stop-color="#a75d2f"/></linearGradient><linearGradient id="flatbread" x2=".3" y2="1"><stop stop-color="#ffedbe"/><stop offset="1" stop-color="#d59a55"/></linearGradient><linearGradient id="roast" x2=".2" y2="1"><stop stop-color="#e6a269"/><stop offset=".55" stop-color="#b86436"/><stop offset="1" stop-color="#874425"/></linearGradient><linearGradient id="bowl" x2="0" y2="1"><stop stop-color="#fff1dd"/><stop offset="1" stop-color="#bc9978"/></linearGradient><linearGradient id="glass" x2="1" y2=".3"><stop stop-color="#d5ad7f"/><stop offset=".3" stop-color="#f8e3c6"/><stop offset="1" stop-color="#bd956d"/></linearGradient><linearGradient id="can" x2="1" y2="0"><stop stop-color="#a83431"/><stop offset=".45" stop-color="#dd7771"/><stop offset="1" stop-color="#8f2b29"/></linearGradient><radialGradient id="bg"><stop stop-color="#fff8eb"/><stop offset="1" stop-color="#e9d8c6"/></radialGradient></defs><rect width="240" height="140" fill="url(#bg)"/><ellipse cx="120" cy="111" rx="86" ry="15" fill="#806448" opacity=".13"/><ellipse cx="120" cy="81" rx="93" ry="49" fill="#d6c0a7"/><ellipse cx="120" cy="77" rx="93" ry="49" fill="#fff9ee"/><ellipse cx="120" cy="77" rx="81" ry="41" fill="#f1e3d0"/>'+art[key]+'</svg>';
  return "data:image/svg+xml,"+encodeURIComponent(svg);
}
