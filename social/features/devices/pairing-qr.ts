/** Pairing QRs contain only a public, same-origin request ID. */
export function devicePairingId(raw:string,origin:string){
 const candidate=new URL(raw);
 if(candidate.origin!==origin||candidate.pathname!=='/social/devices')throw Error('This QR code is not a ownsfera device pairing code.');
 const id=candidate.searchParams.get('approve');
 if(!id||!/^[a-zA-Z0-9_-]{32}$/.test(id))throw Error('Invalid pairing QR code.');
 return id;
}
