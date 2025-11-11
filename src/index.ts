import 'dotenv/config';
import { createServer } from './api/server.js';
import { AppConfig } from './types/index.js';
import { X402Handler } from './x402/payment.js';
import { SolanaPaymentVerifier } from './x402/verify.js';

function loadConfig(): AppConfig {
    return {
        port: parseInt(process.env.PORT || '3000', 10),
        host: process.env.HOST || '0.0.0.0',
        baseUrl: process.env.BASE_URL || 'http://localhost:3000',
        solana: {
            rpcUrl:
                process.env.SOLANA_RPC_URL || 'https://api.devnet.solana.com',
            cashMint: process.env.CASH_MINT || '', // wen CA?
            cashDecimals: parseInt(process.env.CASH_DECIMALS || '9', 10),
        },
    };
}

async function main(): Promise<void> {
    const config = loadConfig();

    const verifier = new SolanaPaymentVerifier(config.solana);
    const x402Handler = new X402Handler(verifier, config.solana.cashMint);
    const server = createServer(x402Handler, { baseUrl: config.baseUrl });

    try {
        await server.listen({
            port: config.port,
            host: config.host,
        });

        console.log(`
✅ Server running at: ${config.baseUrl}
Netwofk: ${
            config.solana.rpcUrl.includes('devnet')
                ? 'Solana Devnet'
                : 'Solana Mainnet'
        }
Payment Token: CASH (${config.solana.cashMint})

API Endpoints:
   POST   /register-paywall  - Create a new paywall
   GET    /go/:id            - Access paywalled content (402 if unpaid)
   GET    /paywall/:id       - Get paywall info`);
    } catch (err) {
        server.log.error(err);
        process.exit(1);
    }
}

process.on('SIGINT', () => {
    console.log('\n👋 exiting...');
    process.exit(0);
});

process.on('SIGTERM', () => {
    console.log('\n👋 terminating...'); //
    process.exit(0);
});

main().catch((err) => {
    console.error('Fatal error:', err);
    process.exit(1);
});
