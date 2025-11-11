import cors from '@fastify/cors';
import axios from 'axios';
import Fastify, { FastifyInstance } from 'fastify';
import { nanoid } from 'nanoid';
import { storage } from '../storage/db.js';
import {
    CreatePaywallRequest,
    CreatePaywallRequestSchema,
    CreatePaywallResponse,
    Paywall,
} from '../types/index.js';
import { X402Handler } from '../x402/payment.js';

export function createServer(
    x402Handler: X402Handler,
    config: { baseUrl: string }
): FastifyInstance {
    const fastify = Fastify({
        logger: {
            level: 'info',
            transport: {
                target: 'pino-pretty',
            },
        },
    });

    fastify.register(cors, {
        origin: true,
        credentials: true,
    });

    fastify.post<{ Body: CreatePaywallRequest }>(
        '/register-paywall',
        {
            schema: {
                body: {
                    type: 'object',
                    required: ['targetUrl', 'priceUSDC', 'recipientAddress'],
                    properties: {
                        targetUrl: { type: 'string', format: 'uri' },
                        priceUSDC: {
                            type: 'number',
                            minimum: 0.01,
                            maximum: 1000,
                        },
                        recipientAddress: {
                            type: 'string',
                            minLength: 32,
                            maxLength: 44,
                        },
                    },
                },
            },
        },
        async (request, reply) => {
            try {
                const data = CreatePaywallRequestSchema.parse(request.body);

                const paywall: Paywall = {
                    id: nanoid(10),
                    targetUrl: data.targetUrl,
                    priceUSDC: data.priceUSDC,
                    recipientAddress: data.recipientAddress,
                    createdAt: new Date(),
                    accessCount: 0,
                    createdBy: request.ip,
                };

                storage.createPaywall(paywall);

                const response: CreatePaywallResponse = {
                    success: true,
                    paywall: {
                        id: paywall.id,
                        paywallUrl: `${config.baseUrl}/go/${paywall.id}`,
                        targetUrl: paywall.targetUrl,
                        priceUSDC: paywall.priceUSDC,
                        recipientAddress: paywall.recipientAddress,
                    },
                };

                return reply.status(201).send(response);
            } catch (error) {
                request.log.error(error);
                return reply.status(400).send({
                    success: false,
                    error:
                        error instanceof Error
                            ? error.message
                            : 'Invalid request',
                });
            }
        }
    );

    fastify.get<{ Params: { id: string } }>(
        '/go/:id',
        async (request, reply) => {
            const { id } = request.params;

            const paywall = storage.getPaywall(id);
            if (!paywall) {
                return reply.status(404).send({
                    success: false,
                    error: 'Paywall not found',
                });
            }

            const paymentProof = x402Handler.extractPaymentProof(
                request.headers as Record<string, string>
            );

            if (!paymentProof) {
                const response = x402Handler.generate402Response(paywall);
                const headers = x402Handler.generate402Headers(paywall);

                reply.status(402);
                Object.entries(headers).forEach(([key, value]) => {
                    reply.header(key, value);
                });

                return reply.send(response);
            }

            const verification = await x402Handler.verifyAndGrantAccess(
                id,
                paymentProof
            );

            if (!verification.granted) {
                return reply.status(403).send({
                    success: false,
                    error: verification.error || 'Payment verification failed',
                });
            }

            try {
                // only as PoC
                const targetResponse = await axios.get(paywall.targetUrl, {
                    headers: {
                        'User-Agent': 'Redio-Proxy/1.0',
                    },
                    validateStatus: () => true,
                    responseType: 'arraybuffer',
                });

                reply.status(targetResponse.status);

                const headersToForward = [
                    'content-type',
                    'content-length',
                    'cache-control',
                ];
                headersToForward.forEach((header) => {
                    const value = targetResponse.headers[header];
                    if (value) {
                        reply.header(header, value);
                    }
                });

                reply.header('X-Redio-Paid', 'true');
                reply.header('X-Redio-Amount', paywall.priceUSDC.toString());

                return reply.send(targetResponse.data);
            } catch (error) {
                request.log.error(
                    { error, targetUrl: paywall.targetUrl },
                    'Failed to fetch target URL'
                );
                return reply.status(502).send({
                    success: false,
                    error: 'Failed to fetch target resource',
                });
            }
        }
    );

    fastify.get<{ Params: { id: string } }>(
        '/paywall/:id',
        async (request, reply) => {
            const { id } = request.params;
            const paywall = storage.getPaywall(id);

            if (!paywall) {
                return reply.status(404).send({
                    success: false,
                    error: 'Paywall not found',
                });
            }

            return reply.send({
                success: true,
                paywall: {
                    id: paywall.id,
                    paywallUrl: `${config.baseUrl}/go/${paywall.id}`,
                    targetUrl: paywall.targetUrl,
                    priceUSDC: paywall.priceUSDC,
                    recipientAddress: paywall.recipientAddress,
                    accessCount: paywall.accessCount,
                    createdAt: paywall.createdAt.toISOString(),
                },
            });
        }
    );

    fastify.get('/stats', async (_request, reply) => {
        const stats = storage.getStats();
        return reply.send({
            success: true,
            stats,
        });
    });

    fastify.get('/health', async (_request, reply) => {
        return reply.send({
            success: true,
            status: 'healthy',
            timestamp: new Date().toISOString(),
        });
    });

    return fastify;
}
