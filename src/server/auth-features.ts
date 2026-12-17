/** Server feature availability; account enrollment and recovery consent are separate. */
type AuthFeatureEnv = Readonly<Record<string,string|undefined>>;
type AuthMode = {guest:boolean; demo:boolean};

// Unset or empty uses the default. Keep the explicit 1 override and fail
// closed for 0 or invalid operator-provided values.
function enabledByDefault(value:string|undefined){
 return value===undefined||value===''||value==='1';
}

export function authFeatures(env:AuthFeatureEnv,mode:AuthMode){
 const accessKey=!mode.guest&&!mode.demo&&enabledByDefault(env.ACCESS_KEY_AUTH);
 return {accessKey,familyRecovery:accessKey&&enabledByDefault(env.FAMILY_RECOVERY)};
}
