from django.urls import path
from .views import AgentChatView, RecommenderView, KnowledgeManagementView

urlpatterns = [
    path('chat/', AgentChatView.as_view(), name='agent-chat'),
    path('recommend/', RecommenderView.as_view(), name='agent-recommend'),
    path('knowledge/', KnowledgeManagementView.as_view(), name='agent-knowledge'),
    path('knowledge/<int:pk>/', KnowledgeManagementView.as_view(), name='agent-knowledge-detail'),
]
