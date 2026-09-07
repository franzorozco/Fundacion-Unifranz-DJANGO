from django.urls import path
from .views import AgentChatView, RecommenderView, KnowledgeManagementView, CopilotView

urlpatterns = [
    path('chat/', AgentChatView.as_view(), name='agent-chat'),
    path('recommend/', RecommenderView.as_view(), name='agent-recommend'),
    path('knowledge/', KnowledgeManagementView.as_view(), name='agent-knowledge'),
    path('knowledge/<int:pk>/', KnowledgeManagementView.as_view(), name='agent-knowledge-detail'),
    path('copilot/generate/', CopilotView.as_view(), name='agent-copilot-generate'),
]
