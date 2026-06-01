from django.urls import path
from .views import AgentChatView, RecommenderView

urlpatterns = [
    path('chat/', AgentChatView.as_view(), name='agent-chat'),
    path('recommend/', RecommenderView.as_view(), name='agent-recommend'),
]
