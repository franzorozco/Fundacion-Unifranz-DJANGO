from django.contrib import admin
from .models import (
    AgentConversation,
    AgentMessage,
    DocumentKnowledge,
    AgentActionProposal,
    AgentProactiveAlert,
    AgentExecutionTrace,
)

class AgentMessageInline(admin.TabularInline):
    model = AgentMessage
    extra = 0
    readonly_fields = ('sender', 'text', 'canal', 'meta', 'created_at')
    can_delete = False

@admin.register(AgentConversation)
class AgentConversationAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'title', 'created_at', 'updated_at')
    list_filter = ('user', 'created_at')
    search_fields = ('user__email', 'title')
    inlines = [AgentMessageInline]

@admin.register(DocumentKnowledge)
class DocumentKnowledgeAdmin(admin.ModelAdmin):
    list_display = ('id', 'title', 'source', 'created_at')
    search_fields = ('title', 'content', 'source')
    readonly_fields = ('created_at',)

@admin.register(AgentActionProposal)
class AgentActionProposalAdmin(admin.ModelAdmin):
    list_display = ('id', 'title', 'action_type', 'status', 'requested_by', 'reviewed_by', 'created_at')
    list_filter = ('status', 'action_type', 'created_at')
    search_fields = ('title', 'description')
    readonly_fields = ('created_at', 'executed_at')

@admin.register(AgentProactiveAlert)
class AgentProactiveAlertAdmin(admin.ModelAdmin):
    list_display = ('id', 'severity', 'category', 'title', 'is_resolved', 'created_at')
    list_filter = ('severity', 'category', 'is_resolved', 'created_at')
    search_fields = ('title', 'summary')
    readonly_fields = ('created_at', 'resolved_at')

@admin.register(AgentExecutionTrace)
class AgentExecutionTraceAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'architecture', 'total_latency_ms', 'success', 'created_at')
    list_filter = ('success', 'architecture', 'created_at')
    search_fields = ('user_message', 'supervisor_reasoning')
    readonly_fields = ('created_at',)
