import test from 'node:test';
import assert from 'node:assert/strict';
import {authFeatures} from './server/auth-features.js';
import {accessKeyPage} from './server/access-key-page.js';

const authenticated={guest:false,demo:false};
test('authentication features default on without variables; explicit 0 and invalid values disable them',()=>{
 for(const env of [{},{ACCESS_KEY_AUTH:'',FAMILY_RECOVERY:''},{ACCESS_KEY_AUTH:'1',FAMILY_RECOVERY:'1'}]){
  assert.deepEqual(authFeatures(env,authenticated),{accessKey:true,familyRecovery:true});
 }
 for(const value of ['0','false','unexpected']){
  assert.deepEqual(authFeatures({ACCESS_KEY_AUTH:value,FAMILY_RECOVERY:'1'},authenticated),{accessKey:false,familyRecovery:false});
  assert.deepEqual(authFeatures({FAMILY_RECOVERY:value},authenticated),{accessKey:true,familyRecovery:false});
 }
});
test('guest and demo sessions never enable the new routes, even with explicit 1',()=>{
 for(const mode of [{guest:true,demo:false},{guest:false,demo:true},{guest:true,demo:true}]){
  assert.deepEqual(authFeatures({},mode),{accessKey:false,familyRecovery:false});
  assert.deepEqual(authFeatures({ACCESS_KEY_AUTH:'1',FAMILY_RECOVERY:'1'},mode),{accessKey:false,familyRecovery:false});
 }
});
test('default recovery availability shows the link on login; settings are managed in Family and Profiles',()=>{
 for(const mode of ['login','signup'] as const){
  assert.match(accessKeyPage(mode,authFeatures({},authenticated).familyRecovery),/href="\/family-recovery"/);
  assert.match(accessKeyPage(mode,true),/<nav class="nav">/);
  assert.doesNotMatch(accessKeyPage(mode,authFeatures({FAMILY_RECOVERY:'0'},authenticated).familyRecovery),/href="\/family-recovery"/);
 }
 assert.doesNotMatch(accessKeyPage('manage',true),/href="\/family-recovery"/);
});
