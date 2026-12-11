// Development server with built-in sample data (no backend). Everything shown is marked as fixture data.
process.env.VITE_TWILLBY_FIXTURES = '1';
const {createServer} = await import('vite');
const server = await createServer({server: {port: Number(process.env.PORT ?? 5199), host: '127.0.0.1', strictPort: true}});
await server.listen();
server.printUrls();
console.log('\nSample scenarios: /app?fixture=member  /app/organizer?fixture=organizer  /app/provider?fixture=provider  /?fixture=signedout');
