import test from 'node:test';
import assert from 'node:assert/strict';
import { personalPosition, coursePositions } from '../server/missions.mjs';

function fixture(){
  const state={editions:[{id:'e'}],volunteers:[{id:'v',firstName:'A',lastName:'B',active:true,editionIds:['e']}],assignments:[],posts:[]};
  const link={volunteerId:'v',editionId:'e',expires:Date.now()+3600000};
  let saved=null;
  return {state,db:{
    volunteerLink:async token=>token==='valid'?link:null,
    read:async()=>({state}),
    saveVolunteerPosition:async(token,p)=>{saved=p;},
    listVolunteerPositions:async()=>saved?[saved]:[],
    clearVolunteerPosition:async()=>{saved=null;}
  }};
}
const gps=()=>({lat:46,lng:-1,accuracy:12,mode:'live',capturedAt:Date.now()});

test('native GPS consent bounds the server-side position lifetime and the PC sees that position',async()=>{
  const {db}=fixture(), shareUntil=Date.now()+30000;
  const reply=await personalPosition(db,'valid',{...gps(),shareUntil});
  assert.equal(reply.expires,shareUntil);
  const rows=await coursePositions(db,'e');
  assert.equal(rows.length,1);
  assert.equal(rows[0].name,'A B');
  assert.equal(rows[0].expires,shareUntil);
  await personalPosition(db,'valid',null);
  assert.deepEqual(await coursePositions(db,'e'),[]);
});

test('native GPS rejects expired consent and delayed fixes; legacy foreground and once still work',async()=>{
  const {db}=fixture();
  await assert.rejects(personalPosition(db,'valid',{...gps(),shareUntil:Date.now()-1}),{status:422});
  await assert.rejects(personalPosition(db,'valid',{...gps(),capturedAt:Date.now()-61000,shareUntil:Date.now()+30000}),{status:422});
  await assert.rejects(personalPosition(db,'invalid',{...gps(),shareUntil:Date.now()+30000}),{status:403});
  assert.deepEqual(await coursePositions(db,'e'),[]);
  const live=await personalPosition(db,'valid',gps());
  assert.equal(live.expires-live.at,120000);
  const once=await personalPosition(db,'valid',{...gps(),mode:'once'});
  assert.equal(once.expires-once.at,900000);
});
