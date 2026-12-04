import { api } from './api';
import { Conversation, ChatResponse, Message, MessageRole } from '../types';

export const chatService = {
    // Public/Widget Chat Interaction
    sendMessage: async (payload: {
        query: string;
        tenant_id: string;
        conversation_id?: string | null;
        user_identifier?: string;
        selected_product_id?: string; // productId of the product card the visitor tapped
    }, apiKey?: string): Promise<ChatResponse> => {
        const headers: any = {};
        if (apiKey) {
            headers['X-API-Key'] = apiKey;
        }

        // Only send selected_product_id when a product card was tapped
        const { selected_product_id, ...rest } = payload;
        const body = selected_product_id ? { ...rest, selected_product_id } : rest;

        const res = await api.post<ChatResponse>('/chat', body, { headers });
        return res.data;
    },

    // Admin / Authorized Methods
    getTenantConversations: async (tenantId: string, skip: number = 0, limit: number = 100): Promise<Conversation[]> => {
        const res = await api.get<Conversation[]>(`/chat/tenants/${tenantId}/conversations`, {
            params: { skip, limit }
        });
        return res.data;
    },

    getTenantConversationCount: async (tenantId: string): Promise<number> => {
        const res = await api.get<{ count: number }>(`/chat/tenants/${tenantId}/conversations/count`);
        return res.data.count;
    },

    getBulkTenantConversationCounts: async (tenantIds: string[]): Promise<Record<string, number>> => {
        const res = await api.post<{ counts: Record<string, number> }>('/chat/tenants/conversations/counts/bulk', {
            tenant_ids: tenantIds
        });
        return res.data.counts;
    },

    getConversation: async (conversationId: string): Promise<Conversation> => {
        const res = await api.get<Conversation>(`/chat/conversations/${conversationId}`);
        return res.data;
    },

    getMessages: async (conversationId: string): Promise<Message[]> => {
        // Backend Message model might differ slightly from frontend Message interface.
        // We'll map if necessary.
        // Backend Message: { message_id, conversation_id, role, content, sources, created_at, ... }
        // Frontend Message: { id, role, text, timestamp, ... }

        // Backend Message model might differ slightly from frontend Message interface.
        // We'll map if necessary.
        // Backend Message: { message_id, conversation_id, role, content, sources, created_at, ... }
        // Frontend Message: { id, role, text, timestamp, ... }

        const res = await api.get<any[]>(`/chat/conversations/${conversationId}/messages?limit=1000`);

        return res.data.map(msg => ({
            id: msg.message_id,
            role: msg.role === 'assistant' ? MessageRole.Bot : msg.role, // Map 'assistant' -> 'model'
            text: msg.content,
            timestamp: new Date(msg.created_at),
            isSummary: false, // Backend doesn't persist summary flag explicitly usually
            // sources: msg.sources 
            // We might want to extend frontend Message to support sources?
        }));
    }
};
