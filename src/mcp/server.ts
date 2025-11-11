import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
    CallToolRequestSchema,
    ListToolsRequestSchema,
    Tool,
} from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';
import { nanoid } from 'nanoid';
import { storage } from '../storage/db.js';
import {
    MCPAccessPaywallArgs,
    MCPCreatePaywallArgs,
    MCPListPaywallsArgs,
    Paywall,
} from '../types/index.js';

export class RedioMCPServer {
    private server: Server;
    private baseUrl: string;

    constructor(baseUrl: string) {
        this.baseUrl = baseUrl;
        this.server = new Server(
            {
                name: 'redio',
                version: '1.0.0',
            },
            {
                capabilities: {
                    tools: {},
                },
            }
        );

        this.setupHandlers();
    }

    private setupHandlers(): void {
        this.server.setRequestHandler(ListToolsRequestSchema, async () => {
            return {
                tools: this.getTools(),
            };
        });

        this.server.setRequestHandler(
            CallToolRequestSchema,
            async (request) => {
                const { name, arguments: args } = request.params;

                switch (name) {
                    case 'create_paywall':
                        return await this.createPaywall(
                            args as unknown as MCPCreatePaywallArgs
                        );

                    case 'access_paywall':
                        return await this.accessPaywall(
                            args as unknown as MCPAccessPaywallArgs
                        );

                    case 'list_paywalls':
                        return await this.listPaywalls(
                            args as MCPListPaywallsArgs
                        );

                    case 'get_paywall_info':
                        return await this.getPaywallInfo(
                            args as { paywallId: string }
                        );

                    default:
                        throw new Error(`Unknown tool: ${name}`);
                }
            }
        );
    }

    // todo: generate better one with claude thinking longer, make it more optimal for AI agent
    private getTools(): Tool[] {
        return [
            {
                name: 'create_paywall',
                description:
                    'Create a new x402 paywall for any URL or API endpoint. ' +
                    'This allows you to monetize access to any web resource. ' +
                    'Returns a paywall URL that requires payment before serving content.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        targetUrl: {
                            type: 'string',
                            description:
                                'The URL to put behind a paywall (must be a valid HTTP/HTTPS URL)',
                        },
                        priceUSDC: {
                            type: 'number',
                            description:
                                'Price in CASH stablecoin (e.g., 0.01 for 1 cent, 1.00 for $1)',
                            minimum: 0.01,
                            maximum: 1000,
                        },
                        recipientAddress: {
                            type: 'string',
                            description:
                                'Solana wallet address to receive payments',
                        },
                    },
                    required: ['targetUrl', 'priceUSDC', 'recipientAddress'],
                },
            },
            {
                name: 'access_paywall',
                description:
                    'Access a paywalled resource by providing payment proof. ' +
                    'After paying on Solana, use this tool to retrieve the protected content.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        paywallId: {
                            type: 'string',
                            description: 'The paywall ID to access',
                        },
                        paymentSignature: {
                            type: 'string',
                            description:
                                'Solana transaction signature proving payment',
                        },
                    },
                    required: ['paywallId', 'paymentSignature'],
                },
            },
            {
                name: 'list_paywalls',
                description:
                    'List all paywalls you have created. ' +
                    'Useful for managing your monetized resources.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        limit: {
                            type: 'number',
                            description:
                                'Maximum number of paywalls to return (default: 10)',
                            default: 10,
                        },
                    },
                },
            },
            {
                name: 'get_paywall_info',
                description:
                    'Get detailed information about a specific paywall, ' +
                    'including price, target URL, and access statistics.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        paywallId: {
                            type: 'string',
                            description: 'The paywall ID to query',
                        },
                    },
                    required: ['paywallId'],
                },
            },
        ];
    }

    private async createPaywall(args: MCPCreatePaywallArgs) {
        try {
            new URL(args.targetUrl);

            const paywall: Paywall = {
                id: nanoid(10),
                targetUrl: args.targetUrl,
                priceUSDC: args.priceUSDC,
                recipientAddress: args.recipientAddress,
                createdAt: new Date(),
                accessCount: 0,
                createdBy: 'mcp-agent',
            };

            storage.createPaywall(paywall);

            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(
                            {
                                success: true,
                                paywall: {
                                    id: paywall.id,
                                    paywallUrl: `${this.baseUrl}/go/${paywall.id}`,
                                    targetUrl: paywall.targetUrl,
                                    priceUSDC: paywall.priceUSDC,
                                    recipientAddress: paywall.recipientAddress,
                                },
                                message:
                                    'Paywall created successfully! ' +
                                    'Share the paywallUrl to monetize your resource. ' +
                                    'When accessed, users will receive a 402 Payment Required response with payment instructions.',
                            },
                            null,
                            2
                        ),
                    },
                ],
            };
        } catch (error) {
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(
                            {
                                success: false,
                                error:
                                    error instanceof Error
                                        ? error.message
                                        : 'Failed to create paywall',
                            },
                            null,
                            2
                        ),
                    },
                ],
                isError: true,
            };
        }
    }

    private async accessPaywall(args: MCPAccessPaywallArgs) {
        try {
            const paywallUrl = `${this.baseUrl}/go/${args.paywallId}`;

            const response = await axios.get(paywallUrl, {
                headers: {
                    'X-Payment-Signature': args.paymentSignature,
                    'X-Payment-Token': 'CASH',
                    'X-Payment-Timestamp': Date.now().toString(),
                },
                validateStatus: () => true,
            });

            if (response.status === 200) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: JSON.stringify(
                                {
                                    success: true,
                                    status: 'paid',
                                    content: response.data,
                                    message:
                                        'Payment verified! Access granted.',
                                },
                                null,
                                2
                            ),
                        },
                    ],
                };
            } else {
                return {
                    content: [
                        {
                            type: 'text',
                            text: JSON.stringify(
                                {
                                    success: false,
                                    status: response.status,
                                    error:
                                        response.data?.error ||
                                        'Payment verification failed',
                                },
                                null,
                                2
                            ),
                        },
                    ],
                    isError: true,
                };
            }
        } catch (error) {
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(
                            {
                                success: false,
                                error:
                                    error instanceof Error
                                        ? error.message
                                        : 'Failed to access paywall',
                            },
                            null,
                            2
                        ),
                    },
                ],
                isError: true,
            };
        }
    }

    private async listPaywalls(args: MCPListPaywallsArgs) {
        try {
            const paywalls = storage.getAllPaywalls({ createdBy: 'mcp-agent' });
            const limited = paywalls.slice(0, args.limit || 10);

            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(
                            {
                                success: true,
                                count: limited.length,
                                paywalls: limited.map((p) => ({
                                    id: p.id,
                                    paywallUrl: `${this.baseUrl}/go/${p.id}`,
                                    targetUrl: p.targetUrl,
                                    priceUSDC: p.priceUSDC,
                                    accessCount: p.accessCount,
                                    createdAt: p.createdAt.toISOString(),
                                })),
                            },
                            null,
                            2
                        ),
                    },
                ],
            };
        } catch (error) {
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(
                            {
                                success: false,
                                error:
                                    error instanceof Error
                                        ? error.message
                                        : 'Failed to list paywalls',
                            },
                            null,
                            2
                        ),
                    },
                ],
                isError: true,
            };
        }
    }

    private async getPaywallInfo(args: { paywallId: string }) {
        try {
            const paywall = storage.getPaywall(args.paywallId);

            if (!paywall) {
                return {
                    content: [
                        {
                            type: 'text',
                            text: JSON.stringify(
                                {
                                    success: false,
                                    error: 'Paywall not found',
                                },
                                null,
                                2
                            ),
                        },
                    ],
                    isError: true,
                };
            }

            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(
                            {
                                success: true,
                                paywall: {
                                    id: paywall.id,
                                    paywallUrl: `${this.baseUrl}/go/${paywall.id}`,
                                    targetUrl: paywall.targetUrl,
                                    priceUSDC: paywall.priceUSDC,
                                    recipientAddress: paywall.recipientAddress,
                                    accessCount: paywall.accessCount,
                                    createdAt: paywall.createdAt.toISOString(),
                                },
                            },
                            null,
                            2
                        ),
                    },
                ],
            };
        } catch (error) {
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(
                            {
                                success: false,
                                error:
                                    error instanceof Error
                                        ? error.message
                                        : 'Failed to get paywall info',
                            },
                            null,
                            2
                        ),
                    },
                ],
                isError: true,
            };
        }
    }

    async start(): Promise<void> {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        console.error('Redio MCP Server running on stdio');
    }
}

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
    const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
    const mcpServer = new RedioMCPServer(baseUrl);
    mcpServer.start().catch(console.error);
}
