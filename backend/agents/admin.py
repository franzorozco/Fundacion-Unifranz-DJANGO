from django.contrib import admin
from .models import AgentConversation, AgentMessage, DocumentKnowledge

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
