// Compatibility entry point for deployments that still invoke the retired worker.
// No storage access, browser launch, cache mutation or queued requests.
console.info('Marketplace collection disabled');
const idle=setInterval(()=>{},60000);
function stop(){clearInterval(idle)}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
