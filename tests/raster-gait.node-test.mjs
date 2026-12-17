import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseGaitPose, FOOT_CONTACT, footingTransform, groundedTilt, yyqFootMotion } from '../packages/cortico-world-desktop-pet/web/raster-gait.js';
import { chooseWolfPose } from '../packages/cortico-world-desktop-pet/web/ruian-wolf/wolf-motion.js';

const frame=(mode,phase,speed)=>({mode,gait:{phase,speed}});
const select=(f,reduced=false)=>chooseGaitPose(f,reduced,'idle',['a','b'],['c','d']);

test('only real travel advances walking poses, with a standing first/last or reduced-motion frame',()=>{
 assert.equal(select({mode:'idle'}),null);
 assert.equal(select({mode:'walk'}),null); // still compatible with older hosts
 assert.equal(select(frame('walk',2,0)), 'idle');
 assert.equal(select(frame('walk',4,7)), 'b');
 assert.equal(select(frame('walk',0,45)), 'a');
 assert.equal(select(frame('run',4,200)), 'd');
 assert.equal(select(frame('walk',Infinity,55)), 'idle');
 assert.equal(select(frame('run',4,200),true),'idle');
});

test('wolf native travel is not hidden behind talking, a temporary motion cue or a listening pose',()=>{
 const mock={now:1,low:false,listening:true,thinking:false,cue:{word:'wolf-water',at:.8}};
 assert.equal(chooseWolfPose(frame('walk',4,59),mock),'step-b');
 assert.equal(chooseWolfPose(frame('run',0,195),mock),'run-a');
 assert.equal(chooseWolfPose(frame('run',0,0),mock),'idle');
 assert.equal(chooseWolfPose({mode:'idle'},mock),'listen');
 assert.equal(chooseWolfPose({mode:'drag'},mock),'grab');
});

test('normalization obeys facing and leaves docked art and non-stance cues exactly as before',()=>{
 const x=footingTransform('wolf','step-a');
 assert.equal(x,'translate(245 8.5) scale(-1 1)');
 assert.match(footingTransform('wolf','run-b'),/scale\(-1 1\)/);
 assert.doesNotMatch(footingTransform('lxk','walk-a'),/scale/);
 assert.equal(footingTransform('yyq','idle'),'translate(-1 17.5)');
 assert.equal(footingTransform('wolf','step-a',true),'');
 assert.equal(footingTransform('wolf','drink'),'');
 assert.equal(groundedTilt('walk',1,4,false),0);
 assert.equal(groundedTilt('walk',1,4,true),5);
 assert.equal(groundedTilt('air',2,7,false),9);
});

test('measured shoe silhouette properties shrink and center the three static contact shadows',()=>{
 assert.equal(FOOT_CONTACT.yyq.x,128);
 assert.equal(FOOT_CONTACT.yyq.width,39);
 assert.ok(FOOT_CONTACT.wolf.width>FOOT_CONTACT.lxk.width);
 assert.ok(FOOT_CONTACT.lxk.width>FOOT_CONTACT.yyq.width);
 assert.ok(FOOT_CONTACT.yyq.depth<10);
});

test('YYQ has complementary feet and stance compensation for the planted shoe',()=>{
 const atZero=yyqFootMotion(0,false,70), atHalf=yyqFootMotion(Math.PI,false,70);
 assert.ok(atZero[0].lift>0 && atZero[1].lift===0);
 assert.ok(atHalf[1].lift>0 && atHalf[0].lift===0);
 const neutralShoeY=237.5;
 for (const run of [false,true]) for (let t=0;t<6.283;t+=.1) {
  const frames=yyqFootMotion(t,run,130);
  assert.ok(Math.min(...frames.map(z=>z.lift))<1e-9);
  for (const [i,f] of frames.entries()) {
   const r=f.deg*Math.PI/180;
   const y=f.y+([118.5,139.5][i]-f.x)*Math.sin(r)+(neutralShoeY-f.y)*Math.cos(r)+f.rise;
   assert.ok(Math.abs(y+f.lift-neutralShoeY)<1e-8);
  }
 }
 assert.ok(Math.abs(yyqFootMotion(1,true,220)[0].deg)>Math.abs(yyqFootMotion(1,false,68)[0].deg));
});
