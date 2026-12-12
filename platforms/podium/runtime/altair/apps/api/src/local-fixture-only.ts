/** Retained standalone compatibility fixture only. Integrated delivery uses Podium identity.
 * Reject production and implicit startup before any listener or database client is initialized. */
if(process.env.SAPLINGS_LEGACY_DELIVERY_DEV!=='true'||!['development','test'].includes(process.env.NODE_ENV??'')){
 throw Error('Legacy delivery API is local fixture only. Use Podium for integrated delivery.');
}
export {};
