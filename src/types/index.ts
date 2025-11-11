import { z } from 'zod';

export const PaywallSchema = z.object({
    id: z.string(),
    targetUrl: z.string().url(),
    priceUSDC: z.number().positive(),
    recipientAddress: z.string(),
    createdAt: z.date(),
    accessCount: z.number().default(0),
    createdBy: z.string().optional(),
});

export type Paywall = z.infer<typeof PaywallSchema>;

export const CreatePaywallRequestSchema = z.object({
    targetUrl: z.string().url(),
    priceUSDC: z.number().positive().max(10), // micropayment imo is $10
    recipientAddress: z.string().min(32).max(44),
});

export type CreatePaywallRequest = z.infer<typeof CreatePaywallRequestSchema>;

export interface CreatePaywallResponse {
    success: true;
    paywall: {
        id: string;
        paywallUrl: string;
        targetUrl: string;
        priceUSDC: number;
        recipientAddress: string;
    };
}

export const PaymentProofSchema = z.object({
    signature: z.string(),
    amount: z.number().positive(),
    token: z.literal('CASH'),
    timestamp: z.number(),
    payer: z.string(),
});

export type PaymentProof = z.infer<typeof PaymentProofSchema>;

export interface X402PaymentRequired {
    statusCode: 402;
    message: 'Payment Required';
    payment: {
        amount: number;
        currency: 'CASH';
        recipient: string;
        network: 'solana';
        methods: Array<{
            type: 'solana-transfer';
            token: 'CASH';
            mint: string;
            recipient: string;
        }>;
    };
    paywall: {
        id: string;
        targetUrl: string;
    };
}

export interface X402PaymentHeaders {
    'X-Payment-Required': 'true';
    'X-Payment-Amount': string;
    'X-Payment-Currency': 'CASH';
    'X-Payment-Recipient': string;
    'X-Payment-Network': 'solana';
}

export interface SolanaConfig {
    rpcUrl: string;
    cashMint: string;
    cashDecimals: number;
}

export interface PaymentVerification {
    valid: boolean;
    signature: string;
    amount: number;
    payer: string;
    recipient: string;
    timestamp: number;
    error?: string;
}

export interface MCPCreatePaywallArgs {
    targetUrl: string;
    priceUSDC: number;
    recipientAddress: string;
}

export interface MCPAccessPaywallArgs {
    paywallId: string;
    paymentSignature: string;
}

export interface MCPListPaywallsArgs {
    createdBy?: string;
    limit?: number;
}

export interface MCPPaywallInfo {
    id: string;
    paywallUrl: string;
    targetUrl: string;
    priceUSDC: number;
    recipientAddress: string;
    accessCount: number;
    createdAt: string;
}

export interface PaywallStore {
    paywalls: Map<string, Paywall>;
    accessLogs: Map<string, AccessLog[]>; // paywallId -> logs
}

export interface AccessLog {
    paywallId: string;
    accessedAt: Date;
    payer: string;
    signature: string;
    amount: number;
}

export class PaywallNotFoundError extends Error {
    constructor(id: string) {
        super(`Paywall not found: ${id}`);
        this.name = 'PaywallNotFoundError';
    }
}

export class PaymentVerificationError extends Error {
    constructor(message: string) {
        super(`Payment verification failed: ${message}`);
        this.name = 'PaymentVerificationError';
    }
}

export class InvalidPaywallError extends Error {
    constructor(message: string) {
        super(`Invalid paywall: ${message}`);
        this.name = 'InvalidPaywallError';
    }
}

export interface AppConfig {
    port: number;
    host: string;
    baseUrl: string;
    solana: SolanaConfig;
}

export type Result<T, E = Error> =
    | { success: true; data: T }
    | { success: false; error: E };
