// Pruebas reales de navegador, siempre con SQLite en memoria y puertos efímeros.
// Ejecutar: node --import tsx scripts/pruebas-visuales.mjs [10|11|14|avatar]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
process.env.NODE_TEST_CONTEXT = 'visuales';
const { configureDatabase } = await import('../src/data/db.ts');
configureDatabase(':memory:');
const { setMotor } = await import('../src/services/ia-imagen.ts');
const prohibido = async () => { throw new Error('IA de pago bloqueada en pruebas'); };
setMotor({generar:prohibido, editar:prohibido, localizarCara:prohibido, comprobarVariante:prohibido});
const { crearServidor } = await import('../src/panel/server.ts');
const dirReferencias = await mkdtemp(join(tmpdir(), 'crid4m-referencias-visuales-'));
let sbConectado=false;
const server = crearServidor({estado:()=>({conectado:sbConectado,destino:'Prueba aislada',intentosFallidos:0}),acciones:async()=>[],ejecutarAccion:async()=>{throw Error('Streamer.bot bloqueado');}},async()=>{throw Error('OBS bloqueado');},dirReferencias);
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const raiz=`http://127.0.0.1:${server.address().port}`;
const perfil=await mkdtemp(join(tmpdir(),'crid4m-navegador-'));
const destino=resolve(process.env.CRID4M_CAPTURAS_DIR || '../StreamerBotApi-fase2-capturas');await mkdir(destino,{recursive:true});
const edge=spawn(process.env.EDGE_BIN || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--disable-gpu','--remote-debugging-port=0',`--user-data-dir=${perfil}`,'--no-first-run','--mute-audio','about:blank'],{windowsHide:true,stdio:'ignore'});
const esperar=ms=>new Promise(r=>setTimeout(r,ms));
let socket, siguiente=0;const pendientes=new Map();
function pedir(method,params={}) { return new Promise((ok,ko)=>{const id=++siguiente;const t=setTimeout(()=>{pendientes.delete(id);ko(Error(`CDP agotado: ${method}`));},15000);pendientes.set(id,{ok,ko,t});socket.send(JSON.stringify({id,method,params}));}); }
async function evaluar(expression) { const r=await pedir('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value; }
async function abrir(ruta,w=1366,h=768) {await pedir('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});await pedir('Page.navigate',{url:raiz+ruta});await esperar(1800);}
async function captura(nombre,clip){const r=await pedir('Page.captureScreenshot',{format:'png',...(clip?{clip:{...clip,scale:1}}:{})});await writeFile(join(destino,`${nombre}.png`),Buffer.from(r.data,'base64'));}
try {
  let puerto;
  for(let i=0;i<100;i++){try{puerto=Number((await readFile(join(perfil,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await esperar(100);}}
  assert.ok(puerto,'Edge debe abrir su puerto de prueba');
  const paginas=await(await fetch(`http://127.0.0.1:${puerto}/json`)).json();
  socket=new WebSocket(paginas.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise(r=>socket.onopen=r);
  socket.onmessage=async e=>{const m=JSON.parse(e.data);if(m.id){const p=pendientes.get(m.id);if(p){clearTimeout(p.t);pendientes.delete(m.id);m.error?p.ko(Error(JSON.stringify(m.error))):p.ok(m.result);}}else if(m.method==='Fetch.requestPaused'){const {requestId,request}=m.params;await pedir(request.url.startsWith(raiz+'/')||request.url.startsWith('data:')?'Fetch.continueRequest':'Fetch.failRequest',{requestId,...(!request.url.startsWith(raiz+'/')&&!request.url.startsWith('data:')?{errorReason:'BlockedByClient'}:{})}).catch(e=>{if(!e.message.includes('Invalid InterceptionId'))console.error('Interceptación:',e.message);});}};
  await pedir('Page.enable');await pedir('Fetch.enable',{patterns:[{urlPattern:'*'}]});
  const caso=process.argv[2]||'10';
  if(caso==='mmo-panel') {
    await abrir('/#/mundo',1366,768);
    assert.equal(await evaluar("(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.length===new Set(ids).size})()"),true,'los ids del panel son únicos');
    assert.equal(await evaluar("document.querySelector('#m-vista iframe').getAttribute('src')"),'/biblioteca/overlays/mmo.html');
    await evaluar("document.querySelector('[data-mundo-vista=atlas]').click()");
    assert.equal(await evaluar("document.querySelector('#m-vista iframe').getAttribute('src')"),'/biblioteca/overlays/mmo-atlas.html');
    assert.equal(await evaluar("document.querySelector('[data-mundo-vista=atlas]').getAttribute('aria-pressed')"),'true');
    assert.equal(await evaluar("document.querySelector('#m-demo-enlace').getAttribute('href')"),'/biblioteca/overlays/mmo-atlas.html?demo=1');
    await evaluar("document.querySelector('#w-obs-comprobar').click()");
    for(let i=0;i<30 && !(await evaluar("document.querySelector('#w-obs-estado').textContent.includes('No se pudo comprobar OBS')"));i++) await esperar(100);
    assert.equal(await evaluar("document.querySelector('#w-obs-estado').textContent"),'No se pudo comprobar OBS.');
    await esperar(1500);
    await captura('mmo-panel-atlas');
    await evaluar("document.querySelector('[data-mundo-vista=diorama]').click()");
    assert.equal(await evaluar("document.querySelector('#m-vista iframe').getAttribute('src')"),'/biblioteca/overlays/mmo.html');
    assert.equal(await evaluar("document.querySelector('#m-demo-enlace').getAttribute('href')"),'/biblioteca/overlays/mmo.html?demo=1&v=2');
    await abrir('/#/mundo',390,844);
    await evaluar("document.querySelector('[data-mundo-vista=atlas]').click()");
    assert.equal(await evaluar("document.documentElement.scrollWidth<=390"),true,'el panel no desborda en móvil');
    await esperar(1000);
    await evaluar("document.querySelector('#m-vista').scrollIntoView({block:'center'})");
    await esperar(1600);
    await captura('mmo-panel-atlas-movil');
  }
  if(caso==='mmo-senda') {
    await abrir('/biblioteca/overlays/mmo.html?demo=1',1920,1080);
    await evaluar("demoAccion('explorar')");
    assert.equal(await evaluar("document.querySelectorAll('#senda-pasos i').length"),4);
    assert.equal(await evaluar("document.querySelectorAll('#senda-pasos i.encendido').length"),1);
    await evaluar("demoAccion('grupo')");
    assert.equal(await evaluar("document.querySelectorAll('#senda-pasos i').length"),12);
    assert.equal(await evaluar("document.querySelectorAll('#senda-pasos i.encendido').length"),9);
    assert.equal(await evaluar("document.querySelector('#aporte-vivo').textContent.includes('objetivo 12')"),true,'explica el cambio de meta');
    await evaluar("demo.objetivo.actual++;demo.participantes.find(p=>p.nombre==='Mara').aporte++;demo.acciones.unshift({quien:'Mara',texto:'avanza por la senda.',at:new Date().toISOString()});demoPintar()");
    assert.equal(await evaluar("document.querySelector('#aporte-vivo').textContent"),'+1 Mara');
    assert.equal(await evaluar("document.querySelectorAll('#compania-viva figure.avanza').length"),0,'no anima el personaje de otra persona');
    assert.equal(await evaluar("document.querySelector('#aventurero-nombre').textContent"),'Mara','el globo coincide con el aporte nuevo');
    assert.equal(await evaluar("(()=>{const linea=document.querySelector('#senda-progreso');linea.style.transition='none';const ultimo=[...document.querySelectorAll('#senda-pasos i.encendido')].at(-1).getBoundingClientRect();return Math.abs(linea.getBoundingClientRect().right-(ultimo.left+ultimo.width/2))<2})()"),true,'la línea termina en el último paso real');
    await captura('mmo-senda-grupo');
    await evaluar("demo.objetivo.meta=14;demoPintar()");
    assert.equal(await evaluar("document.querySelectorAll('#senda-pasos i').length"),14,'caben los 14 pasos del camino arriesgado');
    await captura('mmo-senda-catorce');
  }
  if(caso==='espectadores')for(const etiqueta of ['1','0']) {
    // Encima de un fondo del canal, para ver la placa como sobre el juego.
    await abrir(`/biblioteca/overlays/espectadores.html?demo=1&etiqueta=${etiqueta}`,640,200);
    for(let i=0;i<30;i++){if(await evaluar("document.querySelector('#icono').naturalWidth>0"))break;await esperar(100);}
    await evaluar("document.body.style.background=\"#111 url('../imagenes/fondos/oscuro-charla-2026-09-28T21-05-48.png') 30% 20% / 1920px auto\"");
    assert.equal(await evaluar("document.querySelector('#contador').hidden"),false);
    assert.equal(await evaluar("document.querySelector('#cifra').textContent.replace(/\\D/g,'').length>0"),true);
    // Un número fijo, sin el giro de las cifras a medias.
    await evaluar("poner(12);document.querySelectorAll('.rueda span').forEach(s=>{s.style.transition='none'});document.querySelector('#contador').classList.remove('sube')");
    await esperar(150);
    assert.equal(await evaluar("document.querySelector('#etiqueta').hidden"),etiqueta==='0');
    await captura(etiqueta==='1'?'espectadores':'espectadores-solo-numero',{x:0,y:0,width:360,height:140});
  }
  if(caso==='espectadores') {
    // Sin directo, la ruta da null y la placa se oculta.
    await abrir('/biblioteca/overlays/espectadores.html',640,200);await esperar(800);
    assert.equal(await evaluar("document.querySelector('#contador').hidden"),true);
  }
  if(caso==='mmo-prueba') {
    const mmo = await import('../src/interactions/mmo/index.ts');
    const dueno = {id:'crid4m',login:'crid4m',displayName:'Crid4m',isBroadcaster:true,isModerator:false,isVip:false,isSubscriber:false,rawRole:null};
    mmo.comando('!mundo probar',dueno,'prueba-visual',Date.now());
    await abrir('/biblioteca/overlays/mmo.html',1920,1080);
    assert.equal(await evaluar("document.querySelector('#prueba-visual').hidden"),false);
    assert.equal(await evaluar("document.body.dataset.viva"),'calma');
    await captura('mmo-prueba-calma');
    await esperar(7500);
    await esperar(3200); // la escena consulta el endpoint cada 3 s
    assert.equal(await evaluar("document.body.dataset.viva"),'expedicion');
    assert.equal(await evaluar("document.querySelector('#prueba-visual').hidden"),false);
    await captura('mmo-prueba-expedicion');
    assert.equal(mmo.estado().fase,'calma','el recorrido no cambia el estado real');
  }
  if(caso==='mmo-auditoria') {
    const mmo = await import('../src/interactions/mmo/index.ts');
    const dueno = {id:'crid4m',login:'crid4m',displayName:'Crid4m',isBroadcaster:true,isModerator:false,isVip:false,isSubscriber:false,rawRole:null};
    const fases = ['calma','expedicion','expedicion','expedicion','resultado','expedicion','expedicion','expedicion','resultado'];
    for(let paso=0;paso<9;paso++) {
      mmo.comando('!mundo probar',dueno,`auditoria-${paso}`,Date.now()-paso*7000);
      await abrir('/biblioteca/overlays/mmo.html',1920,1080);
      assert.equal(await evaluar("document.querySelector('#prueba-visual').hidden"),false);
      if(paso===7) {
        assert.equal(await evaluar("document.body.classList.contains('pausado')"),true,'el paso 7 muestra la pausa');
        assert.equal(await evaluar("document.body.classList.contains('diorama')"),true,'la pausa conserva el diorama');
        assert.equal(await evaluar("document.querySelector('#viva-titulo').textContent"),'El tiempo se detiene');
      }
      assert.equal(await evaluar("document.body.dataset.viva"),fases[paso],`fase del paso ${paso}`);
      await captura(`mmo-prueba-${paso}`);
      console.log(`Escena ${paso}: ${await evaluar("document.body.dataset.viva")} · ${await evaluar("document.body.dataset.region")}`);
    }
    assert.equal(mmo.estado().fase,'calma','la prueba visual no altera el mundo real');
  }
  if(caso==='mmo-faroles') {
    await abrir('/biblioteca/overlays/mmo.html?demo=1&auto=faroles',1920,1080);
    assert.equal(await evaluar("document.body.dataset.region"),'marisma');
    assert.ok(await evaluar("document.querySelectorAll('#faroles .encendido').length")>0,'la Marisma enciende faroles al explorar');
    assert.equal(await evaluar("getComputedStyle(document.querySelector('#faroles .encendido')).backgroundImage.includes('radial-gradient')"),true,'solo se añade luz al farol pintado');
    assert.equal(await evaluar("document.querySelector('#faroles').parentElement.id"),'capas','la luz acompaña al fondo cuando se mueve');
    await evaluar("document.querySelector('#encrucijada').hidden=true; document.querySelector('#demo-controles').hidden=true; document.querySelector('#transicion-mundo').classList.remove('viaje'); document.querySelector('#aventurero').hidden=true");
    await captura('mmo-faroles-fondo');
  }
  if(caso==='mmo-marisma-ritmo') {
    await abrir('/biblioteca/overlays/mmo.html?demo=1&auto=marisma',1920,1080);
    await evaluar("document.querySelector('#transicion-mundo').classList.remove('viaje')");
    const antes=Number(await evaluar("document.querySelectorAll('#faroles .encendido').length"));
    assert.equal(antes,2,'dos faroles encendidos antes del aporte');
    await evaluar("demoAccion('explorar')");
    assert.equal(await evaluar("document.querySelectorAll('#faroles .encendido').length"),3,'el avance enciende otro farol');
    assert.equal(await evaluar("document.querySelector('#compania-viva figure.avanza') !== null"),true,'el personaje reacciona');
    assert.equal(await evaluar("document.querySelector('#capas').classList.contains('impulso')"),true,'la cámara sigue el avance');
    assert.equal(await evaluar("getComputedStyle(document.querySelector('#capas')).animationDuration"),'0.85s','el impulso conserva su duración breve');
    assert.equal(await evaluar("document.querySelector('#acciones').textContent.includes('farol hundido')"),true,'la acción de prueba corresponde a la Marisma');
    await evaluar("document.querySelector('#demo-controles').hidden=true; document.querySelector('#aventurero').hidden=true");
    await esperar(300);
    await captura('mmo-marisma-avance');
  }
  if(caso==='mmo-climas') {
    await abrir('/biblioteca/overlays/mmo.html?demo=1&auto=marisma',1920,1080);
    await evaluar("document.querySelector('#demo-controles').hidden=true;document.querySelector('#transicion-mundo').classList.remove('viaje');document.querySelector('#aventurero').hidden=true");
    for(const clima of ['amanecer','noche','tormenta']) {
      await evaluar(`demo.clima='${clima}';demoPintar();document.querySelector('#momento-vivo').hidden=true`);
      await esperar(1750);
      assert.equal(await evaluar('document.body.dataset.clima'),clima,'el estado conserva el clima de la expedición');
      await captura(`mmo-clima-${clima}`);
    }
  }
  if(caso==='mmo-materia') {
    await abrir('/biblioteca/overlays/mmo.html?demo=1',1920,1080);
    await pedir('Page.bringToFront');
    await pedir('Emulation.setFocusEmulationEnabled',{enabled:true});
    const muestras = "(()=>{const c=document.querySelector('#efecto-region');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let visibles=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)visibles++;return visibles})()";
    const muestrasAccion = muestras.replace('#efecto-region','#efecto-accion');
    for(const region of ['bosque','cantera','marisma']) {
      await pedir('Page.bringToFront');
      await evaluar(`demoAccion('${region==='bosque'?'reiniciar':region}')`);
      if(region==='bosque') await evaluar("demoAccion('explorar')");
      await evaluar("document.querySelector('#demo-controles').hidden=true;document.querySelector('#transicion-mundo').classList.remove('viaje')");
      await esperar(1600);
      let pixels=0;
      for(let intento=0;intento<25&&pixels<=100;intento++){pixels=await evaluar(muestras);if(pixels<=100){await pedir('Page.bringToFront');await esperar(100);}}
      assert.ok(pixels>100,'el ambiente pintado contiene luz visible');
      await captura(`mmo-materia-${region}-reposo`);
      const antes=Number(await evaluar("document.documentElement.dataset.segmentos || 0"));
      await evaluar("demoAccion('explorar')");
      assert.equal(Number(await evaluar("document.documentElement.dataset.segmentos || 0")),antes+1,'cada aporte de prueba dispara una reacción nueva');
      await esperar(500);
      assert.ok(await evaluar(muestrasAccion)>100,'el aporte sale de un personaje visible');
      await captura(`mmo-materia-${region}-aporte`);
      await esperar(450);
      await captura(`mmo-materia-${region}-impacto`);
      await esperar(300);
      await captura(`mmo-materia-${region}-respuesta`);
      if(region==='bosque') assert.equal(await evaluar("document.querySelector('#momento-titulo').textContent"),'El Velo se abre','el primer aporte presenta la expedición');
    }
    await pedir('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await pedir('Page.bringToFront');
    await esperar(500);
    assert.equal(await evaluar(muestras),0,'movimiento reducido detiene y limpia el lienzo');
    assert.equal(await evaluar(muestrasAccion),0,'movimiento reducido limpia la accion del personaje');
    await pedir('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await evaluar("demo.acciones.unshift({quien:'',texto:'Un cuervo vigila el sendero.',at:new Date().toISOString(),suceso:true});demoPintar()");
    assert.equal(await evaluar("document.querySelector('#momento-titulo').textContent"),'Un cuervo vigila el sendero.','el titular usa el suceso del estado');
    const momentos=await evaluar("document.documentElement.dataset.momentos");
    await esperar(1000);
    assert.equal(await evaluar("document.documentElement.dataset.momentos"),momentos,'el sondeo no presenta el mismo suceso dos veces');
    await evaluar("document.querySelector('#momento-vivo').getAnimations().forEach(a=>a.finish())");
    await captura('mmo-materia-suceso');
    await evaluar("demoAccion('encrucijada')");
    assert.equal(await evaluar("document.querySelector('#momento-vivo').hidden"),true,'la encrucijada tiene prioridad visual');
    await evaluar("demoAccion('pausa')");
    assert.equal(await evaluar("document.querySelector('#momento-vivo').hidden"),true,'la pausa oculta el suceso temporal');
  }
  if(caso==='mmo-elenco') {
    await abrir('/biblioteca/overlays/mmo.html?demo=1&auto=group',1920,1080);
    assert.deepEqual(await evaluar('AVATARES'),['portadora-lumbre.webp','rasgavelos.webp','cantora-faroles.webp','guardiana-ambar.webp','despertador-eco.webp','cartografo-grieta.webp']);
    assert.equal(await evaluar("document.querySelectorAll('#compania-viva img').length"),3);
    assert.equal(await evaluar("new Set([...document.querySelectorAll('#compania-viva img')].map(img => img.src)).size"),3,'la compañía visible no repite personaje');
    assert.equal(await evaluar("Promise.all(AVATARES.map(nombre => new Promise(resolve => { const img = new Image(); img.onload = () => resolve(img.naturalWidth > 0); img.onerror = () => resolve(false); img.src = '../imagenes/mmo/avatares/' + nombre; }))).then(resultados => resultados.every(Boolean))"),true,'los seis personajes cargan en el navegador');
    await evaluar("document.querySelector('#demo-controles').hidden=true; document.querySelector('#transicion-mundo').classList.remove('viaje')");
    await captura('mmo-elenco-victoria');
  }
  if(caso==='mmo') {
    const mmo = await import('../src/interactions/mmo/index.ts');
    const streams = await import('../src/data/streams.ts');
    const inicio = Date.now() - 3*mmo.ACCION_MS;
    streams.openAt(new Date(inicio).toISOString());mmo.activar(inicio);
    sbConectado=true;mmo.setChatConectado(()=>sbConectado);mmo.setAzar(()=>0.99); // sucesos, sin encrucijadas
    await abrir('/biblioteca/overlays/mmo.html',1920,1080);
    // La escena consulta cada 3 s más lo que tarde el bot: se espera a lo que se busca, no un tiempo fijo.
    const hasta=async(expr)=>{for(let i=0;i<60&&!(await evaluar(expr));i++)await esperar(100);};
    assert.equal(await evaluar("document.querySelector('#estado').textContent"),'En calma');
    // La materia del paisaje se dibuja sobre el diorama, sin puntos CSS.
    assert.equal(await evaluar("document.body.dataset.region"),'refugio');
    assert.equal(await evaluar("document.querySelector('#efecto-region').tagName"),'CANVAS');
    // En calma, el lateral explica cómo se juega en lugar de una barra vacía.
    assert.equal(await evaluar("document.querySelector('#bloque-guia').hidden"),false);
    assert.equal(await evaluar("document.querySelector('#bloque-objetivo').hidden"),true);
    await captura('mmo-vivo-calma');
    const ana={id:'mmo-ana',login:'ana',displayName:'Ana',isBroadcaster:false,isModerator:false,isVip:false,isSubscriber:false,rawRole:null};
    const inicioRespuesta=performance.now();
    for(let i=0;i<3;i++)mmo.explorar(ana,`mmo-visual-${i}`,inicio+i*mmo.ACCION_MS);
    await hasta("document.querySelector('#actual').textContent==='3'");
    const latenciaRespuesta=Math.round(performance.now()-inicioRespuesta);
    assert.ok(latenciaRespuesta<2500,`la escena tardó ${latenciaRespuesta} ms en mostrar la acción`);
    console.log(`MMO: acción visible en ${latenciaRespuesta} ms`);
    assert.equal(await evaluar("document.querySelector('#actual').textContent"),'3');
    assert.equal(await evaluar("document.querySelector('#acciones').textContent.includes('Ana')"),true);
    // Lo nuevo reacciona: la acción entra, el segmento brilla y la cifra sube.
    assert.ok(Number(await evaluar('document.documentElement.dataset.acciones'))>=1,'las acciones nuevas se animan');
    assert.ok(Number(await evaluar('document.documentElement.dataset.segmentos'))>=1,'la barra reacciona al subir');
    assert.equal(await evaluar("document.querySelector('.compania-viva figure')?.classList.contains('avanza')"),true,'el personaje avanza con el aporte');
    assert.equal(await evaluar("document.body.dataset.region"),'bosque');
    assert.equal(await evaluar("document.querySelector('#pista').hidden"),false,'pista para quien acaba de llegar');
    await esperar(1600);
    await captura('mmo-vivo-expedicion');
    // Pausa a mitad: sigue en el lugar, con el tiempo detenido y el progreso a la vista.
    mmo.pausar();
    await hasta("document.querySelector('#estado').textContent==='En pausa'");
    assert.equal(await evaluar("document.body.classList.contains('pausado')"),true);
    assert.equal(await evaluar("document.querySelector('#aviso').textContent.includes('3/4')"),true);
    assert.match(await evaluar("[...document.querySelectorAll('.fondo')].find(f=>!f.classList.contains('oculto')).style.backgroundImage"),/bosque\.png/);
    assert.match(await evaluar("getComputedStyle(document.querySelector('#fondo-a')).filter"),/saturate/);
    await esperar(1600);
    await captura('mmo-vivo-pausa');
    mmo.activar();
    await hasta("document.querySelector('#estado').textContent==='Expedición'");
    // Se corta el directo: tiempo detenido y la escena lo dice, sin cuenta atrás.
    const corte=streams.close();mmo.avanzar();
    await hasta("document.querySelector('#aviso').textContent.includes('espera al directo')");
    assert.equal(await evaluar("document.querySelector('#reloj').textContent"),'El tiempo está detenido');
    await esperar(1600);
    await captura('mmo-vivo-espera-directo');
    streams.open();mmo.avanzar();
    // Streamer.bot se desconecta: el chat no llega y la escena no invita a jugar.
    sbConectado=false;mmo.avanzar();
    await hasta("document.querySelector('#aviso').textContent.includes('Reconectando con el chat')");
    assert.equal(await evaluar("document.querySelector('#pista').hidden"),true);
    assert.equal(await evaluar("document.querySelector('#reloj').textContent"),'El tiempo está detenido','sin chat, el reloj no corre');
    await captura('mmo-vivo-sin-chat');
    sbConectado=true;mmo.avanzar();
    await hasta("document.querySelector('#estado').textContent==='Expedición'");
    void corte;
    mmo.explorar(ana,'mmo-visual-3',inicio+3*mmo.ACCION_MS);
    await hasta("document.querySelector('#aviso').textContent.includes('altar de savia antigua')");
    assert.equal(await evaluar("document.querySelector('#aviso').textContent.includes('altar de savia antigua')"),true);
    assert.equal(await evaluar("document.querySelector('#aviso').textContent.includes('+8 de renombre')"),true);
    assert.equal(await evaluar('document.documentElement.dataset.victorias'),'1');
    assert.equal(await evaluar('document.documentElement.dataset.chispas'),'1');
    assert.equal(await evaluar("document.querySelector('#centro').classList.contains('ganada')"),true);
    await esperar(450);
    // Edge sin ventana no avanza el reloj de las animaciones: se congelan las chispas a 0,7 s para mirarlas.
    await evaluar("document.querySelectorAll('#chispas i').forEach(i=>i.getAnimations().forEach(a=>{a.pause();a.currentTime=700}))");
    assert.ok(await evaluar("[...document.querySelectorAll('#chispas i')].filter(i=>Number(getComputedStyle(i).opacity)>.5).length")>10,'las chispas se ven');
    await captura('mmo-vivo-chispas',{x:360,y:160,width:1200,height:760});
    await esperar(1000);
    await captura('mmo-vivo-resultado');
    const salidaFallida = Date.now()+mmo.DESCANSO_MS+2000;
    mmo.avanzar(salidaFallida);
    mmo.explorar(ana,'mmo-visual-fallo',salidaFallida);
    mmo.avanzar(salidaFallida+mmo.DURACION_MS);
    await hasta("document.querySelector('#aviso').textContent.includes('Nadie pierde nada')");
    assert.equal(await evaluar("document.querySelector('#aviso').textContent.includes('Nadie pierde nada')"),true);
    // Sin completar: el cartel aparece, pero sin destello de victoria. Y el fondo ya es el del lugar.
    assert.equal(await evaluar('document.documentElement.dataset.cierres'),'1');
    assert.equal(await evaluar('document.documentElement.dataset.victorias'),'1','sin destello de victoria');
    await esperar(1600);
    assert.match(await evaluar("[...document.querySelectorAll('.fondo')].find(f=>!f.classList.contains('oculto')).style.backgroundImage"),/cantera\.png/);
    await captura('mmo-vivo-fallo');
    await evaluar("window.fetchReal=window.fetch;window.fetch=async()=>{throw Error('corte simulado')}");
    await hasta("document.querySelector('#estado').textContent==='Reconectando'");
    assert.equal(await evaluar("document.querySelector('#estado').textContent"),'Reconectando');
    await captura('mmo-vivo-desconexion');
    // Cerrado: solo el cartel; sin barra ni acciones que inviten a jugar.
    await evaluar("window.fetch=window.fetchReal");
    mmo.apagar();
    await hasta("document.querySelector('#estado').textContent==='Cerrado'");
    assert.equal(await evaluar("getComputedStyle(document.querySelector('#lateral')).display"),'none');
    await esperar(1600);
    await captura('mmo-vivo-cerrado');
  }
  if(caso==='mmo-contenido') {
    // Seis expediciones completadas: capítulo I de la crónica. Después, la séptima con cada cielo.
    const mmo = await import('../src/interactions/mmo/index.ts');
    const streams = await import('../src/data/streams.ts');
    const { getDb } = await import('../src/data/db.ts');
    sbConectado=true;
    const ana={id:'mmo-ana',login:'ana',displayName:'Ana',isBroadcaster:false,isModerator:false,isVip:false,isSubscriber:false,rawRole:null};
    let t=Date.now()-6*60*60000, n=0;
    streams.openAt(new Date(t-60000).toISOString());mmo.activar(t);
    const completar=()=>{for(;;){mmo.explorar(ana,`c-${n++}`,t);t+=mmo.ACCION_MS;if(mmo.estado().fase==='resultado')return;}};
    for(let i=0;i<5;i++){completar();t+=mmo.DESCANSO_MS;mmo.avanzar(t);}
    await abrir('/biblioteca/overlays/mmo.html',1920,1080);
    // La sexta, en directo para la escena: el cartel anuncia el capítulo.
    t=Date.now()-4*mmo.ACCION_MS;completar();
    const hasta=async(expr)=>{for(let i=0;i<60&&!(await evaluar(expr));i++)await esperar(100);};
    await hasta("document.querySelector('#aviso').textContent.includes('Nuevo capítulo')");
    assert.ok(await evaluar("document.querySelector('#aviso').textContent.includes('Las primeras huellas')"));
    await esperar(1600);
    await captura('mmo-capitulo');
    mmo.avanzar(Date.now()+mmo.DESCANSO_MS+1000);
    await hasta("!document.querySelector('#cronica').hidden");
    assert.ok(await evaluar("document.querySelector('#cronica').textContent.includes('Capítulo I de XV')"));
    assert.equal(await evaluar("document.querySelector('#reliquias').textContent"),'6 / 60');
    await esperar(1600);
    await captura('mmo-cronica');
    // Una encrucijada: dos personas, la votación abierta y luego el camino arriesgado completado.
    mmo.setAzar(()=>0);
    const bea={...ana,id:'mmo-bea',login:'bea',displayName:'Bea'};
    t=Date.now()-2*mmo.ACCION_MS-3000;
    mmo.explorar(ana,'e-1',t);mmo.explorar(bea,'e-2',t+500);mmo.explorar(ana,'e-3',t+mmo.ACCION_MS);
    mmo.comando('!explorar 2',bea,'e-4',t+mmo.ACCION_MS+500);mmo.comando('!explorar 1',ana,'e-5',t+mmo.ACCION_MS+1000);
    mmo.comando('!explorar 2',{...ana,id:'mmo-cai',login:'cai',displayName:'Cai'},'e-6',t+mmo.ACCION_MS+1500);
    await hasta("!document.querySelector('#encrucijada').hidden");
    assert.ok(await evaluar("document.querySelector('#encrucijada').textContent.includes('!explorar 2')"));
    // Edge sin ventana deja la entrada a medias: se quita para ver la tarjeta tal como queda.
    await evaluar("document.querySelector('#encrucijada').style.animation='none';document.querySelectorAll('.fondo,.capas,.clima').forEach(e=>e.style.transition='none');document.querySelectorAll('.nuevo').forEach(e=>e.classList.remove('nuevo'))");
    await esperar(300);
    await captura('mmo-encrucijada');
    // Vence la votación (gana la 2) y se completa el camino largo.
    const { VOTO_MS } = await import('../src/interactions/mmo/contenido.ts');
    let te=Date.now()+VOTO_MS;mmo.avanzar(te);
    assert.equal(mmo.estado().encrucijada.decision,2);
    for(let k=0;mmo.estado().fase==='expedicion'&&k<20;k++){te+=mmo.ACCION_MS;mmo.explorar(ana,`f-a${k}`,te);mmo.explorar(bea,`f-b${k}`,te+1);}
    await hasta("document.querySelector('#aviso').textContent.includes('Camino arriesgado')");
    await esperar(1600);
    await captura('mmo-arriesgado');
    mmo.avanzar(te+mmo.DESCANSO_MS+1000);
    await hasta("!document.querySelector('#cronica').hidden");
    // La séptima: se fuerza cada cielo en la base para mirarlos todos.
    t=Date.now()-2*mmo.ACCION_MS-5000;mmo.explorar(ana,'s-1',t);mmo.explorar(ana,'s-2',t+mmo.ACCION_MS);
    const id=mmo.estado().acciones.length&&getDb().prepare('SELECT expedicion_id FROM mmo_world').get().expedicion_id;
    for(const clima of ['dia','amanecer','ocaso','noche','niebla','tormenta']){
      getDb().prepare('UPDATE mmo_expediciones SET clima=? WHERE expedicion_id=?').run(clima,id);
      await hasta(`document.body.dataset.clima==='${clima}'`);
      assert.equal(await evaluar('document.body.dataset.clima'),clima);
      // Edge sin ventana no termina los fundidos: se quitan para ver el cielo final.
      await evaluar("document.querySelectorAll('.clima,.capas,.fondo').forEach(e=>e.style.transition='none')");
      await esperar(300);
      await captura(`mmo-clima-${clima}`);
    }
  }
  if(caso==='mundo-panel') {
    // La pestaña Mundo del panel con una expedición en marcha, en escritorio y en móvil.
    const mmo = await import('../src/interactions/mmo/index.ts');
    const streams = await import('../src/data/streams.ts');
    const inicio = Date.now() - 2*mmo.ACCION_MS;
    streams.openAt(new Date(inicio).toISOString());mmo.activar(inicio);
    const gente=['Ana','Bruno'].map(n=>({id:`mmo-${n}`,login:n.toLowerCase(),displayName:n,isBroadcaster:false,isModerator:false,isVip:false,isSubscriber:false,rawRole:null}));
    mmo.explorar(gente[0],'panel-1',inicio);mmo.explorar(gente[1],'panel-2',inicio+1000);mmo.explorar(gente[0],'panel-3',inicio+mmo.ACCION_MS+1000);
    for(const [w,alto] of [[1366,900],[390,844]]){
      await abrir('/#/mundo',w,alto);await evaluar("irA('mundo')");
      for(let i=0;i<40&&!(await evaluar("document.querySelector('#m-datos').textContent.includes('3 / 6')"));i++)await esperar(100);
      assert.equal(await evaluar("document.querySelector('#m-modo').textContent"),'Activo');
      assert.equal(await evaluar("document.querySelector('#m-activar').disabled"),true);
      assert.ok(await evaluar("document.querySelector('#m-datos').textContent.includes('Ana (2), Bruno (1)')"));
      assert.equal(await evaluar("document.documentElement.scrollWidth<=innerWidth"),true,'sin desbordar en horizontal');
      await esperar(1500);
      await captura(`mundo-panel-${w}`);
    }
    // Sin directo: lo avisa en vez de quedarse callado.
    streams.close();
    await evaluar("cargarMundo()");
    assert.ok(await evaluar("document.querySelector('#m-avisos').textContent.includes('No hay directo')"));
    await captura('mundo-panel-sin-directo');
  }
  if(caso==='charla-compartida') {
    await abrir('/biblioteca/overlays/charla-compartida.html?demo=1',1920,1080);
    assert.equal(await evaluar("document.querySelector('.demo-muestra').getBoundingClientRect().width"),850);
    assert.equal(await evaluar("getComputedStyle(document.querySelector('.demo-muestra')).opacity"),'1');
    assert.equal(await evaluar("document.querySelector('.pie .detalle')"),null);
    await captura('charla-compartida-concepto');
    await abrir('/#/escenas',1366,950);
    await evaluar("irA('escenas');elegirEscena('compartir')");
    await esperar(600);
    assert.equal(await evaluar("document.querySelector('[data-tipo=compartir].escena').hidden"),false);
    assert.equal(await evaluar("document.querySelector('#e-compartir-opacidad').value"),'100');
    assert.equal(await evaluar("document.documentElement.scrollWidth<=innerWidth"),true);
    await captura('charla-compartida-panel');
    await evaluar("(()=>{const x=document.querySelector('#e-compartir-opacidad');x.value='70';x.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await esperar(400);
    assert.match(await evaluar("document.querySelector('[data-tipo=compartir].escena iframe').src"),/opacidad=0\.7/);
    await abrir('/#/escenas',390,844);
    await evaluar("irA('escenas');elegirEscena('compartir')");
    await esperar(500);
    assert.equal(await evaluar("document.documentElement.scrollWidth<=innerWidth"),true);
    await captura('charla-compartida-panel-movil');
  }
  if(caso==='avatar-templario') {
    const ruta='imagenes/avatar/oscuro-templario-elyo-aion1';
    const zonas=JSON.parse(await readFile('biblioteca/imagenes/avatar/oscuro-templario-elyo-aion1/info.json','utf8'));
    await abrir(`/biblioteca/overlays/avatar.html?demo=1&imagen=${ruta}&bocadillo=0`,1000,1000);
    await evaluar("pintar=()=>{}");
    await evaluar(`ponerRetrato(${JSON.stringify(ruta)},${JSON.stringify(zonas)},'prueba-visual')`);
    assert.equal(await evaluar("!document.querySelector('#retrato').hidden"),true);
    assert.equal(await evaluar("['r-base','r-medio','r-cerrados','r-contento'].every(id=>document.getElementById(id).naturalWidth===1254)"),true);
    assert.equal(await evaluar("!document.querySelector('#r-cerrados').classList.contains('entera')"),true);
    assert.equal(await evaluar("!document.querySelector('#r-contento').classList.contains('entera')"),true);
    await captura('avatar-templario-elyo');
    await evaluar("document.querySelector('#escena').classList.add('parpadeo')");
    await esperar(150);await captura('avatar-templario-elyo-cerrados');
    await evaluar("document.querySelector('#escena').classList.remove('parpadeo');document.querySelector('#escena').classList.add('feliz')");
    await esperar(180);await captura('avatar-templario-elyo-contento');
  }
  if(caso==='referencias') {
    const { codificar } = await import('../src/services/png.ts');
    const px = new Uint8Array(320*180*4);
    for(let y=0;y<180;y++)for(let x=0;x<320;x++){const i=(y*320+x)*4;px[i]=30+x/3;px[i+1]=60+y/2;px[i+2]=160;px[i+3]=255;}
    const archivo=join(dirReferencias,'referencia-prueba.png');await writeFile(archivo,codificar(320,180,px));
    for(const w of [390,1366]) {
      await abrir(`/?refs=${w}#/biblioteca`,w,w===390?844:1000);await evaluar("irA('biblioteca')");await esperar(500);
      await evaluar("document.querySelector('#ref-juego').value='Lineage 2';document.querySelector('#ref-nombre').value='Referencia de prueba local'");
      const doc=await pedir('DOM.getDocument');const nodo=await pedir('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#ref-archivo'});
      await pedir('DOM.setFileInputFiles',{nodeId:nodo.nodeId,files:[archivo]});
      await evaluar("document.querySelector('#ref-subir').requestSubmit()");
      for(let i=0;i<40;i++){if((await evaluar("document.querySelector('#ref-estado').textContent")).includes('guardada'))break;await esperar(100);}
      assert.match(await evaluar("document.querySelector('#ref-estado').textContent"),/guardada/);
      assert.ok(await evaluar('document.documentElement.scrollWidth<=innerWidth'));
      await captura(`referencias-biblioteca-${w}-despues`);
      await evaluar("irA('escenas')");await esperar(600);
      await evaluar("(()=>{const el=document.querySelector('[data-referencias=inicio]');el.parentElement.open=true;el.open=true;const s=el.querySelector('select');s.selectedIndex=1;s.dispatchEvent(new Event('change'));const uso=el.querySelectorAll('select')[1];uso.value='lugar';uso.dispatchEvent(new Event('change'));el.scrollIntoView({block:'center'});})()");await esperar(400);
      assert.equal(await evaluar("seleccionReferencias('inicio')[0].uso"),'lugar');
      assert.deepEqual(await evaluar("seleccionReferencias('avatar')"),[]);
      assert.ok(await evaluar("document.querySelector('[data-referencias=inicio] img').naturalWidth>0"));
      assert.ok(await evaluar('document.documentElement.scrollWidth<=innerWidth'));
      await captura(`referencias-escenas-${w}-despues`);
      await evaluar("(()=>{const el=document.querySelector('[data-referencias=avatar]');for(let p=el;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;const s=el.querySelector('select');s.selectedIndex=1;s.dispatchEvent(new Event('change'));el.scrollIntoView({block:'center'});})()");await esperar(300);await captura(`referencias-avatar-${w}-despues`);
      // Captura el cuerpo de la generación sin autorizar ni llamar a un proveedor.
      await evaluar("window.apiOriginal=api;window.peticionReferencia=null;api=async(r,b)=>{if(r==='/api/escenas/avatar-ia'){window.peticionReferencia=b;throw Error('Generación bloqueada en prueba visual');}return window.apiOriginal(r,b);};document.querySelector('#e-avatar-generar').disabled=false;document.querySelector('#e-avatar-generar').click()");await esperar(100);
      assert.equal(await evaluar('window.peticionReferencia.referencias.length'),1);
      await evaluar("api=async(r,b)=>{if(r==='/api/escenas/fondo'){window.peticionReferencia=b;throw Error('Generación bloqueada en prueba visual');}return window.apiOriginal(r,b);};const botonFondo=[...document.querySelectorAll('[data-tipo=inicio] button')].find(b=>b.textContent.includes('Generar fondo'));botonFondo.disabled=false;botonFondo.click()");await esperar(100);
      assert.equal(await evaluar('window.peticionReferencia.referencias[0].uso'),'lugar');
      await evaluar('api=window.apiOriginal');
    }
  }
  if(caso==='referencias-antes')for(const w of [390,1366]) {
    await abrir(`/?refs=${w}#/biblioteca`,w,w===390?844:1000);await evaluar("irA('biblioteca')");await esperar(500);await captura(`referencias-biblioteca-${w}-antes`);
    await evaluar("irA('escenas')");await esperar(600);await captura(`referencias-escenas-${w}-antes`);
  }
  if(caso.startsWith('biblioteca')) {
    const antes=caso.endsWith('antes');
    for(const w of [390,1366]) {
      await abrir(`/?biblioteca=${w}#/biblioteca`,w,w===390?844:1000);await evaluar("irA('biblioteca')");await esperar(700);
      await evaluar("document.querySelector('#b-overlays').scrollIntoView({block:'start'})");await esperar(2500);await captura(`biblioteca-${w}-${antes?'antes':'despues'}`);
      if(!antes) {
        assert.ok(await evaluar('document.documentElement.scrollWidth<=innerWidth'));
        assert.equal(await evaluar("VARIANTES_OVERLAY['escena.html'].length"),4);
        assert.ok(await evaluar("VARIANTES_OVERLAY['escena.html'].every(v=>!v.q.includes('demo'))"));
      }
    }
    await abrir('/biblioteca/overlays/escena.html?tipo=inicio&demo=1',1920,1080);await esperar(700);await captura(`escena-fondo-${antes?'antes':'despues'}`);
    if(!antes) {
      assert.equal(await evaluar("document.querySelector('#paisaje')"),null);
      await evaluar("pintarFoto('imagenes/fondos/alegre-inicio-2026-09-27T13-58-37.png')");await esperar(900);
      assert.equal(await evaluar("document.body.classList.contains('con-foto')"),true);
      await evaluar("pintarFoto('imagenes/fondos/no-existe.png')");await esperar(300);
      assert.equal(await evaluar("document.body.classList.contains('con-foto')"),false);
    }
  }
  if(caso==='efectos')for(const w of [390,1366]) {
    await abrir(`/?efectos=${w}#/efectos`,w,w===390?844:1000);await evaluar("irA('efectos')");await esperar(600);
    assert.equal(await evaluar("document.querySelectorAll('[data-prueba-efecto]').length"),5);
    assert.equal(await evaluar("document.querySelector('#preparacion-efectos').open"),false);
    assert.ok(await evaluar('document.documentElement.scrollWidth<=innerWidth'));
    await captura(`efectos-pruebas-${w}-despues`);
    await evaluar("window.Audio=class{play(){return Promise.resolve()}pause(){}};datosEfectos.efectos.find(e=>e.id==='grito').material.find(m=>m.archivo).archivo.duracionSeg=.01;document.querySelector('[data-prueba-efecto=grito]').click()");
    await esperar(600);
    assert.match(await evaluar("document.querySelector('#fx-prueba-estado').textContent"),/Prueba terminada/);
    assert.equal(await evaluar('pruebaEfectoActiva'),false);
    await evaluar("document.querySelector('#l-plegable-pruebas').open=true;irA('loot');document.querySelector('#l-plegable-pruebas').scrollIntoView({block:'center'})");await esperar(300);await captura(`loot-pruebas-${w}-despues`);
  }
  if(caso==='efectos-antes')for(const w of [390,1366]) {
    await abrir(`/?efectos=${w}#/efectos`,w,w===390?844:1000);await evaluar("irA('efectos')");await esperar(600);await captura(`efectos-pruebas-${w}-antes`);
  }
  if(caso.startsWith('combate')&&!['combate-medallon','combate-especial'].includes(caso))for(const [nombre,ruta,ms] of [['duelo','jefe.html?demo=duelo&volumen=0',3800],['jefe','jefe.html?demo=1&jefe=liche&volumen=0',2000]]) {
    await abrir('/biblioteca/overlays/'+ruta,1920,1080);await esperar(ms);await captura(`combate-${nombre}-${caso.endsWith('antes')?'antes':caso==='combate-real'?'tipografia-final':caso==='combate-compacto'?'compacto':'despues'}`);
    if(caso==='combate-compacto') {
      const ancho=await evaluar(`document.querySelector('#${nombre}').getBoundingClientRect().width`);
      assert.ok(ancho <= (nombre==='jefe'?1150:1050),`${nombre}: ancho ${ancho}px`);
    }
    if(caso==='combate' && nombre==='duelo') {
      assert.equal(await evaluar("document.querySelector('#duelo').hidden"),false);
      await esperar(23500);
      assert.equal(await evaluar("document.querySelector('#duelo').hidden"),false,'la demo vuelve a aparecer después de los tres duelos');
    }
  }
  if(caso==='combate') {
    await abrir('/#/biblioteca',1366,900);await evaluar("irA('biblioteca')");await esperar(500);
    assert.equal(await evaluar("[...document.querySelectorAll('#b-overlays strong')].filter(x=>x.textContent==='Duelo · !duelo').length"),1);
    assert.match(await evaluar("[...document.querySelectorAll('#b-overlays article')].find(x=>x.querySelector('strong')?.textContent==='Duelo · !duelo').querySelector('iframe').src"),/demo=duelo/);
    await evaluar("[...document.querySelectorAll('#b-overlays article')].find(x=>x.querySelector('strong')?.textContent==='Duelo · !duelo').scrollIntoView({block:'center'})");await esperar(500);
    await captura('combate-biblioteca-despues');
  }
  if(caso==='combate-real'||caso==='combate-compacto') {
    const sufijo=caso==='combate-compacto'?'compacto':'tipografia-final';
    const colores=new Set(), animaciones=new Set();
    for(const tipo of ['dragon','esqueleto','hidra','golem','liche','arana','kraken','minotauro','tanque','lag']) {
      await abrir(`/biblioteca/overlays/jefe.html?demo=1&jefe=${tipo}&quieto=1&volumen=0`,1920,1080);
      for(let i=0;i<40;i++){if(await evaluar("(()=>{const f=document.querySelector('#foto-combate');return !f.hidden&&f.naturalWidth>0})()"))break;await esperar(200);}
      if(tipo==='liche') await captura(`combate-jefe-entrada-${sufijo}`);
      const datos=await evaluar(`(()=>{const j=document.querySelector('#jefe'),intro=j.classList.contains('intro'),foto=document.querySelector('#foto-combate'),animacionEntrada=getComputedStyle(foto).animationName;j.classList.remove('intro');const n=document.querySelector('#nombre'),p=document.querySelector('.jefe .pista'),r=document.createRange();r.selectNodeContents(p);const pb=p.getBoundingClientRect(),tr=r.getBoundingClientRect();return {tipo:document.body.dataset.jefe,color:document.body.style.getPropertyValue('--t2'),foto:foto.naturalWidth,visible:!foto.hidden,animacionEntrada,animacionFoto:getComputedStyle(foto).animationName,marco:getComputedStyle(j).backgroundImage,fuente:document.fonts.check('700 32px "Cinzel Decorative Local"'),fuentes:[...document.fonts].map(f=>[f.family,f.status]),estilo:getComputedStyle(n).fontFamily,nombreCabe:n.scrollWidth<=n.clientWidth+1,pistaDesvio:Math.abs((tr.left+tr.right-pb.left-pb.right)/2),avisoOculto:document.querySelector('#aviso').hidden,intro};})()`);
      assert.equal(datos.tipo,tipo);assert.ok(datos.foto>0 && datos.visible,JSON.stringify(datos));
      assert.match(datos.animacionEntrada,/retrato-invocar/,JSON.stringify(datos));
      assert.match(datos.animacionFoto,/^retrato-/,JSON.stringify(datos));animaciones.add(datos.animacionFoto);
      assert.match(datos.marco,/jefe-marco\.png/);assert.ok(datos.fuente && datos.nombreCabe && datos.avisoOculto && datos.intro,JSON.stringify(datos));
      assert.ok(datos.pistaDesvio<12,JSON.stringify(datos));colores.add(datos.color);
      if(['dragon','hidra','liche','lag'].includes(tipo))await captura(`combate-jefe-${tipo}-${sufijo}`);
    }
    assert.ok(colores.size>=8,'los jefes mantienen paletas distintas');
    assert.ok(animaciones.size>=6,'los PNG de los jefes tienen movimientos propios');
    await evaluar("numero({tipo:'golpe',dano:24,critico:true,quien:'Prueba'})");
    assert.equal(await evaluar("getComputedStyle(document.querySelector('#foto-combate')).animationName"),'retrato-golpe-critico');
    await esperar(1400);
    assert.equal(await evaluar("getComputedStyle(document.querySelector('#foto-combate')).animationName"),'retrato-glitch');
    await evaluar("especial({n:99,icono:'!',titulo:'Prueba',texto:'Animación',at:Date.now()},'lag')");
    assert.equal(await evaluar("getComputedStyle(document.querySelector('#foto-combate')).animationName"),'retrato-especial');
  }
  if(caso==='combate-especial')for(const [tipo,icono,titulo,texto] of [
    ['dragon','❄','Aliento helado','¡El frío alcanza al grupo!'],['golem','◆','Terremoto','¡Tiembla el suelo!'],
    ['liche','✦','Drenar alma','¡Absorbe la energía del grupo!'],['lag','⚡','Desconexión','¡La señal se corta!'],
    ['esqueleto','💀','Alzar a los muertos','+60 de vida'],['hidra','🐍','Mordisco venenoso','La mitad de daño durante 20 s'],
    ['arana','🕸️','Telaraña','¡Atrapado durante 15 s!'],['kraken','🐙','Tentáculo','¡Arrastrado al fondo durante 15 s!'],
    ['minotauro','🤢','Vomitona','Todos fallan el siguiente golpe'],['tanque','🛡️','Provocación fallida','Se pega solo: −48'],
  ]) {
    await abrir(`/biblioteca/overlays/jefe.html?demo=1&jefe=${tipo}&quieto=1&volumen=0`,1920,1080);
    for(let i=0;i<40;i++){if(await evaluar("document.querySelector('#foto-combate').naturalWidth>0"))break;await esperar(200);}
    await evaluar(`pintar({jefe:{id:2,tipo:${JSON.stringify(tipo)},nombre:document.querySelector('#nombre').textContent,vida:240,vidaMax:400,quedanSeg:120,golpes:[],afectados:[]},final:null});document.querySelector('#rastro').style.transition='none';document.querySelector('#rastro').style.width='60%';if(${JSON.stringify(tipo)}==='lag'){clearInterval(glitchReloj);document.body.classList.remove('glitch')}`);
    await esperar(1000);
    // Efecto e icono pintados (nada de trazos SVG): se precargan al aparecer el jefe.
    for(let i=0;i<30;i++){if(await evaluar("document.querySelector('#efecto-pintura').naturalWidth>0&&document.querySelector('#ce-icono-img').naturalWidth>0"))break;await esperar(100);}
    await evaluar(`especial({n:99,icono:${JSON.stringify(icono)},titulo:${JSON.stringify(titulo)},texto:${JSON.stringify(texto)},at:Date.now()},${JSON.stringify(tipo)})`);
    assert.equal(await evaluar("document.querySelector('#efecto-jefe').classList.contains('"+tipo+"')"),true);
    assert.equal(await evaluar("document.querySelector('#efecto-pintura').naturalWidth>0&&!document.querySelector('#efecto-pintura').hidden"),true,`efecto pintado de ${tipo}`);
    assert.equal(await evaluar("document.querySelector('#ce-icono-img').naturalWidth>0&&document.querySelector('#ce-icono').hidden"),true,`icono pintado de ${tipo}`);
    assert.equal(await evaluar("document.querySelectorAll('#efecto-jefe svg').length"),0);
    assert.equal(await evaluar("document.querySelector('#foto-combate').naturalWidth>0"),true);
    // Sin ventana, el navegador solo pinta al capturar: se congela el efecto en su punto álgido.
    await evaluar("for(const [sel,ms] of [['#efecto-jefe .pintura',800],['#efecto-jefe .halo',500],['#cartel-especial',600]])for(const a of document.querySelector(sel).getAnimations()){a.pause();a.currentTime=ms}");
    await captura(`combate-especial-${tipo}`,{x:360,y:0,width:1200,height:520});
    assert.equal(await evaluar("!document.querySelector('#cartel-especial').hidden"),true);
  }
  if(caso==='combate-aliado')for(const [clase,titulo,texto,tipo] of [
    ['grito','Grito de guerra','Ana · −60 · todo el chat +50 % de daño 20 s','golem'],['refuerzos','Refuerzos','Luis · 5 subs regaladas · 5 golpes · −74','kraken'],
    ['cristal','Golpe de cristal','Pepe · 300 bits · −41','dragon'],['tormenta','Tormenta de cristal','Pepe · 500 bits · −96','liche'],
    ['mecenas','Golpe del mecenas','Mecenas · 1000 bits · −140','tanque'],
  ]) {
    await abrir(`/biblioteca/overlays/jefe.html?demo=1&jefe=${tipo}&quieto=1&volumen=0`,1920,1080);
    for(let i=0;i<40;i++){if(await evaluar("document.querySelector('#foto-combate').naturalWidth>0"))break;await esperar(200);}
    const afectados=clase==='grito'?"[{quien:'Todo el chat +50 %',icono:'📯',quedanSeg:20}]":'[]';
    await evaluar(`pintar({jefe:{id:2,tipo:${JSON.stringify(tipo)},nombre:document.querySelector('#nombre').textContent,vida:240,vidaMax:400,quedanSeg:120,golpes:[],afectados:${afectados}},final:null});document.querySelector('#rastro').style.transition='none';document.querySelector('#rastro').style.width='60%';if(${JSON.stringify(tipo)}==='lag'){clearInterval(glitchReloj);document.body.classList.remove('glitch')}`);
    await esperar(1000);
    for(let i=0;i<30;i++){if(await evaluar(`(()=>{const a=new Image();a.src='../imagenes/jefes/aliados/${clase}.png';return a.complete&&a.naturalWidth>0})()`))break;await esperar(100);}
    const [quien,...resto]=texto.split(' · ');
    await evaluar(`aliadoAtaca({n:99,clase:${JSON.stringify(clase)},icono:'',titulo:${JSON.stringify(titulo)},quien:${JSON.stringify(quien)},texto:${JSON.stringify(resto.join(' · '))},at:Date.now()})`);
    assert.equal(await evaluar("document.querySelector('#cartel-especial').classList.contains('aliado')&&document.querySelector('#ce-aviso').textContent"),'ATAQUE DEL CHAT');
    assert.match(await evaluar("document.querySelector('#aliado-pintura').src"),new RegExp(`aliados/${clase}\\.png$`));
    for(let i=0;i<30;i++){if(await evaluar("document.querySelector('#aliado-pintura').naturalWidth>0&&document.querySelector('#ce-icono-img').naturalWidth>0"))break;await esperar(100);}
    await evaluar("for(const [sel,ms] of [['#efecto-aliado .pintura',800],['#efecto-aliado .halo',800],['#cartel-especial',600]])for(const a of document.querySelector(sel).getAnimations()){a.pause();a.currentTime=ms}");
    await captura(`combate-aliado-${clase}`,{x:360,y:0,width:1200,height:520});
  }
  if(caso==='combate-especial') {
    await abrir('/biblioteca/overlays/jefe.html?demo=especial&jefe=dragon&volumen=0',1920,1080);
    for(let i=0;i<60;i++){if(await evaluar("!document.querySelector('#efecto-jefe').hidden"))break;await esperar(100);}
    assert.equal(await evaluar("!document.querySelector('#efecto-jefe').hidden"),true);
    await abrir('/biblioteca/overlays/jefe.html?demo=especial&jefe=kraken&volumen=0',1920,1080);
    for(let i=0;i<60;i++){if(await evaluar("document.querySelector('#efecto-jefe').classList.contains('kraken')"))break;await esperar(100);}
    assert.match(await evaluar("document.querySelector('#efecto-pintura').src"),/especiales\/kraken\.png$/);
    await abrir('/#/biblioteca',1366,900);await evaluar("irA('biblioteca')");await esperar(600);
    assert.equal(await evaluar("[...document.querySelectorAll('#b-overlays strong')].some(x=>x.textContent==='Ataques especiales')"),true);
    assert.equal(await evaluar("[...document.querySelectorAll('#b-overlays article')].find(x=>x.querySelector('strong')?.textContent==='Ataques especiales').querySelectorAll('.variantes button').length"),10);
  }
  if(caso==='combate-medallon') {
    await abrir('/biblioteca/overlays/jefe.html?demo=1&jefe=liche&quieto=1&volumen=0',1920,1080);
    assert.equal(await evaluar("document.querySelector('#golpes-numero').hidden"),true);
    await captura('combate-medallon-inicial');
    await abrir('/biblioteca/overlays/jefe.html?demo=1&jefe=liche&volumen=0',1920,1080);await esperar(4500);
    const golpes=await evaluar("({n:Number(document.querySelector('#golpes-numero').textContent),visible:!document.querySelector('#golpes-numero').hidden,clase:document.querySelector('#contador-golpes').classList.contains('con-golpes')})");
    assert.ok(golpes.n>0&&golpes.visible&&golpes.clase,JSON.stringify(golpes));
    await captura('combate-medallon-golpes');
  }
  if(caso.startsWith('overlays'))for(const w of [390,1366]) {
    await abrir(`/?overlays=${w}#/overlays`,w,w===390?844:1000);await evaluar("irA('overlays')");await esperar(600);
    await captura(`overlays-streamlabs-${w}-${caso==='overlays-antes'?'antes':'despues'}`);
    if(caso!=='overlays-antes') {
      assert.equal(await evaluar("document.querySelector('#o-tipos').children.length"),2);
      assert.ok(await evaluar("[...document.querySelectorAll('#o-tipos label')].every(x=>!(/Follow|Sub/i.test(x.textContent)))"));
      assert.ok(await evaluar('document.documentElement.scrollWidth<=innerWidth'));
      assert.equal(await evaluar("document.querySelector('#o-rotativo').children.length"),5);
      if(caso==='overlays') {
        const estadoAntes=await evaluar("api('/api/overlays')");
        await evaluar("window.peticionesPrueba=[];window.apiOriginal=api;api=async(r,b)=>{if(b)window.peticionesPrueba.push({r,b});return window.apiOriginal(r,b)};document.querySelector('[data-prueba-alerta=bits]').click()");
        await esperar(900);
        assert.match(await evaluar("document.querySelector('#o-vista-alertas iframe').src"),/tipo=bits/);
        assert.deepEqual(await evaluar('window.peticionesPrueba'),[],'la prueba local no escribe en ninguna API');
        assert.deepEqual(await evaluar("api('/api/overlays')"),estadoAntes);
        await captura(`overlays-local-${w}-despues`);
        assert.doesNotMatch(await evaluar("document.querySelector('.ovl-panel-vista iframe').src"),/demo=1|evento=1/);
        assert.match(await evaluar("document.querySelector('#o-panel-estado').textContent"),/Datos reales|Aún no hay datos/);
        await evaluar("document.querySelector('[data-tarjeta=follow] button').click()");await esperar(400);
        assert.deepEqual(await evaluar("api('/api/overlays').then(d=>d.ajustes.rotativo)"),['cofre','follow','top','sub','meta']);
        await evaluar("document.querySelector('[data-tarjeta=sub] input').click()");await esperar(300);
        await evaluar("document.querySelector('[data-tarjeta=sub] input').click()");await esperar(300);
        assert.deepEqual(await evaluar("api('/api/overlays').then(d=>d.ajustes.rotativo)"),['cofre','follow','top','meta','sub']);
        await evaluar('cargarOverlays()');
        assert.equal(await evaluar("document.querySelector('#o-rotativo').firstChild.dataset.tarjeta"),'cofre');
        assert.match(await evaluar("document.querySelector('.ovl-panel-vista iframe').src"),/orden=cofre,follow,top,meta,sub/);
        await evaluar("document.querySelector('#o-rotativo').scrollIntoView({block:'center'})");await captura(`overlays-orden-${w}-despues`);
        assert.ok(await evaluar('document.documentElement.scrollWidth<=innerWidth'));
        await evaluar("guardarOverlays({accion:'ajustes',ajustes:{rotativo:['cofre','top','follow','sub','meta']}});api=window.apiOriginal");await esperar(300);
      }
    }
  }
  if(caso==='escenas')for(const w of [390,1366]) {
    await abrir(`/?prueba=${w}#/escenas`,w,w===390?844:900);await evaluar("irA('escenas')");await esperar(700);await evaluar('window.scrollTo(0,0)');await esperar(300);
    const antes = await evaluar("api('/api/escenas').then(r=>r.config)");
    for(const tipo of ['inicio','charla','pausa','final']) {
      await evaluar(`document.querySelector('#e-selector [data-tipo=${tipo}]').click()`);await esperar(200);
      const r=await evaluar(`(()=>{const a=document.querySelector('#e-lista > article:not([hidden])'),v=a.querySelector('.overlay-vista'),f=v.querySelector('iframe');return {tipo:a.dataset.tipo,cantidad:document.querySelectorAll('#e-lista > article:not([hidden])').length,scroll:document.documentElement.scrollWidth,ancho:v.clientWidth,marco:f.getBoundingClientRect().width,cuenta:document.querySelector('#e-control-cuenta').hidden,textos:[...document.querySelectorAll('#e-textos label:not([hidden]) input')].map(x=>x.dataset.clave)};})()`);
      assert.equal(r.tipo,tipo);assert.equal(r.cantidad,1);assert.ok(r.scroll<=w,JSON.stringify(r));assert.ok(Math.abs(r.ancho-r.marco)<2,JSON.stringify(r));
      assert.equal(r.cuenta,!['inicio','pausa'].includes(tipo));assert.deepEqual(r.textos,{inicio:['titulo','subtitulo'],charla:['charla'],pausa:['pausa'],final:['final']}[tipo]);
      await captura(`escenas-fase3-${w}-${tipo}-despues`);
    }
    assert.deepEqual(await evaluar("api('/api/escenas').then(r=>r.config)"),antes,'cambiar vista no modifica el directo');
    await evaluar("(()=>{document.querySelector('#e-selector [data-tipo=inicio]').click();const d=document.querySelector('#e-lista > article:not([hidden]) textarea');d.value='Castillo de Aden de Lineage 2';d.closest('details').open=true;document.querySelector('#e-selector [data-tipo=pausa]').click();document.querySelector('#e-selector [data-tipo=inicio]').click()})()");
    assert.equal(await evaluar("document.querySelector('#e-lista > article:not([hidden]) textarea').value"),'Castillo de Aden de Lineage 2');
    await evaluar("document.querySelector('#e-lista > article:not([hidden]) textarea').scrollIntoView({block:'center'})");await captura(`escenas-fase3-${w}-peticion-despues`);
    await evaluar("document.querySelector('#e-control-avatar').scrollIntoView({block:'center'})");await captura(`escenas-fase3-${w}-avatar-despues`);
  }
  if(caso==='escenas-antes')for(const w of [390,1366]) {
    await abrir(`/?prueba=${w}#/escenas`,w,w===390?844:900);await evaluar("irA('escenas')");await esperar(800);await captura(`escenas-fase3-${w}-antes`);
  }
  if(caso==='avatar') {
    for(const [nombre,ruta,puntos,altura] of [
      ['chico','imagenes/avatar/oscuro-2026-09-27T09-12-36',[[413,334],[466,342],[555,342],[614,330]],.22],
    ]) {
      await abrir('/#/escenas',1440,1080);await evaluar("irA('escenas')");await esperar(900);
      await evaluar(`document.querySelector('#e-avatar-personaje').value=${JSON.stringify(ruta)};document.querySelector('#e-avatar-local').click()`);await esperar(800);
      assert.equal(await evaluar("document.querySelector('#avatar-local').open"),true);
      await captura(`avatar-${nombre}-antes`);
      for (const [x,y] of puntos) {
        const rect = await evaluar("(()=>{const r=document.querySelector('#al-lienzo').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()");
        const pos={x:rect.x+x/1024*rect.w,y:rect.y+y/1024*rect.h};
        await pedir('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...pos});await pedir('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...pos});
      }
      await evaluar(`document.querySelector('#al-altura').value=${altura};document.querySelector('#al-altura').dispatchEvent(new Event('input'));document.querySelector('#al-calcular').click()`);
      for(let i=0;i<60;i++){if(!await evaluar("document.querySelector('[data-paso=medio]').disabled"))break;await esperar(250);}
      assert.equal(await evaluar("document.querySelector('[data-paso=medio]').disabled"),false,await evaluar("document.querySelector('#al-estado').textContent"));
      assert.equal(await evaluar("document.querySelector('#al-guardar').disabled"),true);
      for(const paso of ['base','medio','cerrados']) {
        await evaluar(`document.querySelector('[data-paso=${paso}]').click()`);await esperar(400);
        const congelada = await evaluar("document.querySelector('#al-lienzo').toDataURL()");await esperar(200);
        assert.equal(await evaluar("document.querySelector('#al-lienzo').toDataURL()"),congelada);
        await captura(`avatar-${nombre}-${paso}-despues`);
      }
      await evaluar("document.querySelector('#al-revisado').click();document.querySelector('#al-guardar').click()");await esperar(400);
      assert.match(await evaluar("document.querySelector('#al-estado').textContent"),/guardada y activada/);
      const guardada=await evaluar(`api('/api/escenas/avatar-local?personaje=${encodeURIComponent(ruta)}')`);
      assert.equal(guardada.calibracion.puntos.length,4);
      await writeFile(join(destino,`avatar-${nombre}-calibracion-revisada.json`),JSON.stringify(guardada,null,2));
      await evaluar("document.querySelector('#al-altura').dispatchEvent(new Event('input'))");
      assert.equal(await evaluar("document.querySelector('#al-guardar').disabled"),true);
      assert.equal(await evaluar("document.querySelector('#al-revisado').checked"),false);
      // Solo la base de datos en memoria: comprueba integración del overlay sin activar el bot real.
      await evaluar(`api('/api/escenas', {avatar:true,avatarImagen:${JSON.stringify(ruta)}})`);
      await abrir('/biblioteca/overlays/avatar.html',700,900);await esperar(1000);
      assert.ok(await evaluar("document.querySelector('#r-cerrados').src.includes('/api/overlay/avatar-local')"));
      await captura(`avatar-${nombre}-overlay-despues`);
    }
    await abrir('/#/escenas',390,844);await evaluar("irA('escenas')");await esperar(700);
    await evaluar("document.querySelector('#e-avatar-local').click()");await esperar(500);
    assert.ok(await evaluar("document.querySelector('#avatar-local').scrollWidth<=document.querySelector('#avatar-local').clientWidth"));
    await captura('avatar-herramienta-390-despues');
  }
  if(caso==='10')for(const w of [390,768,1366]){
    await abrir('/#/overlays',w,w===390?844:768);await evaluar("irA('overlays')");await esperar(800);
    const medidas=await evaluar(`(()=>{const v=document.querySelector('.ovl-panel-vista'),f=v.querySelector('iframe');return {ancho:innerWidth,scroll:document.documentElement.scrollWidth,visor:v.clientWidth,marco:f.getBoundingClientRect().width};})()`);
    assert.ok(medidas.scroll<=w,JSON.stringify(medidas));assert.ok(Math.abs(medidas.visor-medidas.marco)<2,JSON.stringify(medidas));
    await evaluar("document.querySelector('.ovl-panel-vista').scrollIntoView({block:'center'})");await captura(`10-overlays-${w}-despues`);
    console.log('Correcto: vista proporcional sin desbordamiento',w);
  }
  if(caso==='panel-estilos') {
    await abrir('/#/overlays',1366,768);await evaluar("irA('overlays')");await esperar(500);
    for(const marco of ['pergamino','cristal','estandarte']) {
      await evaluar(`document.querySelector('#o-marco').value='${marco}';document.querySelector('#o-marco').dispatchEvent(new Event('change',{bubbles:true}))`);
      await esperar(1300);
      assert.match(await evaluar("document.querySelector('.ovl-panel-vista iframe').src"),new RegExp(`marco=${marco}`));
      await captura(`panel-${marco}-1366`);
      await evaluar(`document.querySelector('.ovl-panel-vista iframe').src='/biblioteca/overlays/panel.html?demo=1&orden=top&segundos=60&marco=${marco}&opacidad=72'`);
      await esperar(1200);await captura(`panel-${marco}-top-1366`);
    }
    await evaluar("document.querySelector('#o-opacidad').value='60';document.querySelector('#o-opacidad').dispatchEvent(new Event('change',{bubbles:true}))");
    await esperar(400);
    assert.equal(await evaluar("api('/api/overlays').then(d=>d.ajustes.opacidad)"),.6);
    assert.match(await evaluar("document.querySelector('.ovl-panel-vista iframe').src"),/opacidad=60/);
  }
  if(caso==='14')for(const w of [390,1366]) {
    await abrir('/#/directo',w,w===390?844:768);
    await evaluar("irA('directo');document.querySelector('#tab-directo').focus()");
    await pedir('Input.dispatchKeyEvent',{type:'keyDown',key:w===390?'ArrowRight':'ArrowDown'});
    await esperar(800);
    assert.equal(await evaluar('document.activeElement.id'),'tab-loot');
    assert.equal(await evaluar("document.querySelector('#v-loot').hidden"),false);
    assert.equal(await evaluar("document.querySelectorAll('.pestanas button[tabindex=\"0\"]').length"),1);
    assert.equal(await evaluar("document.querySelector('#v-loot').getAttribute('aria-labelledby')"),'tab-loot');
    await evaluar("document.querySelector('#l-regalo-ayuda').scrollIntoView({block:'center'})");
    await captura(`14-teclado-${w}-despues`);
    await pedir('Input.dispatchKeyEvent',{type:'keyDown',key:'End'});
    assert.equal(await evaluar('document.activeElement.id'),'tab-registro');
    await pedir('Input.dispatchKeyEvent',{type:'keyDown',key:'Home'});
    assert.equal(await evaluar('document.activeElement.id'),'tab-directo');
  }
  if(caso.startsWith('11'))for(const [nombre,ruta] of [['escena','escena.html?tipo=inicio&demo=1'],['avatar','avatar.html?demo=1'],['jefe','jefe.html?demo=1&jefe=liche&volumen=0']]){
    await abrir('/biblioteca/overlays/'+ruta,1920,1080);await esperar(3500);await captura(`11-${nombre}-${caso==='11-antes'?'antes':'despues'}`);
    if(caso!=='11-antes')assert.equal(await evaluar(`[...document.querySelectorAll('*')].filter(e=>getComputedStyle(e).filter.includes('blur(')||getComputedStyle(e).backdropFilter!=='none'||(getComputedStyle(e).mixBlendMode!=='normal'&&!e.classList.contains('brillo-ojos'))).length`),0);
  }
  console.log('Pruebas visuales terminadas:',caso,destino);
} finally {
  if(socket?.readyState===1){await pedir('Browser.close').catch(()=>{});socket.close();}
  for(const p of pendientes.values())clearTimeout(p.t);
  edge.kill();await rm(dirReferencias,{recursive:true,force:true});server.closeAllConnections();await new Promise(r=>server.close(r));
}
