from django.urls import path
from .views import (
    AgentChatView,
    AgentChatStreamView,
    AgentConversationListView,
    AgentConversationDetailView,
    AgentActionProposalView,
    AgentProactiveAlertsView,
    AgentTracesView,
    AgentOpsOverviewView,
    AgentExecutiveReportView,
    CampaignAgentsHealthView,
    CampaignAgentPlanView,
    CampaignActivityVolunteersAgentView,
    CampaignDonationsCoverageAgentView,
    CampaignAttendanceAuditAgentView,
    InventoryTriageAgentView,
    InventoryMatchesAgentView,
    InventoryDeliveryRouteAgentView,
    InventoryDeficitsAgentView,
    InventoryArbitrationAgentView,
    HelpRequestVerifiersAgentView,
    HelpRequestRisksAgentView,
    HelpRequestVerificationRouteAgentView,
    VolunteerIntakeRankingAgentView,
    VolunteerIntakeRisksAgentView,
    VolunteerOnboardingAgentView,
    SolicitudesQueueAgentView,
    SolicitudesRisksAgentView,
    CollaboratorsRosterHealthAgentView,
    CollaboratorMatchesAgentView,
    CoordinatorBriefingAgentView,
    TasksHealthAgentView,
    IncomingDonationsAuditAgentView,
    RecommenderView,
    KnowledgeManagementView,
    KnowledgeReindexView,
    CopilotView,
)

urlpatterns = [
    path('chat/', AgentChatView.as_view(), name='agent-chat'),
    path('chat/stream/', AgentChatStreamView.as_view(), name='agent-chat-stream'),
    # Historial de conversaciones
    path('conversations/', AgentConversationListView.as_view(), name='agent-conversations-list'),
    path('conversations/<int:pk>/', AgentConversationDetailView.as_view(), name='agent-conversation-detail'),
    # Nivel 4: Propuestas de acción Human-in-the-Loop
    path('actions/', AgentActionProposalView.as_view(), name='agent-actions-list'),
    path('actions/<int:pk>/confirm/', AgentActionProposalView.as_view(), {'decision': 'confirm'}, name='agent-action-confirm'),
    path('actions/<int:pk>/reject/', AgentActionProposalView.as_view(), {'decision': 'reject'}, name='agent-action-reject'),
    # Nivel 5: Alertas proactivas
    path('alerts/', AgentProactiveAlertsView.as_view(), name='agent-alerts-list'),
    path('alerts/scan/', AgentProactiveAlertsView.as_view(), {'mode': 'scan'}, name='agent-alerts-scan'),
    path('alerts/<int:pk>/resolve/', AgentProactiveAlertsView.as_view(), name='agent-alert-resolve'),
    # Observabilidad / Auditoría AgentOps + Reportes Ejecutivos PDF
    path('traces/', AgentTracesView.as_view(), name='agent-traces'),
    path('ops/overview/', AgentOpsOverviewView.as_view(), name='agent-ops-overview'),
    path('reports/executive/', AgentExecutiveReportView.as_view(), name='agent-executive-report'),
    # Agentes especializados del módulo /campaigns
    path('campaigns/health/', CampaignAgentsHealthView.as_view(), name='agent-campaigns-health'),
    path('campaigns/<int:pk>/health/', CampaignAgentsHealthView.as_view(), name='agent-campaign-health-detail'),
    path('campaigns/<int:pk>/plan/', CampaignAgentPlanView.as_view(), name='agent-campaign-plan'),
    path('campaigns/activities/<int:pk>/volunteers/', CampaignActivityVolunteersAgentView.as_view(), name='agent-campaign-activity-volunteers'),
    path('campaigns/donations-coverage/', CampaignDonationsCoverageAgentView.as_view(), name='agent-campaigns-donations-coverage'),
    path('campaigns/attendance-audit/', CampaignAttendanceAuditAgentView.as_view(), name='agent-campaigns-attendance-audit'),
    # Agentes especializados del módulo /inventario-donaciones
    path('inventory/triage/', InventoryTriageAgentView.as_view(), name='agent-inventory-triage'),
    path('inventory/matches/', InventoryMatchesAgentView.as_view(), name='agent-inventory-matches'),
    path('inventory/delivery-route/', InventoryDeliveryRouteAgentView.as_view(), name='agent-inventory-delivery-route'),
    path('inventory/deficits/', InventoryDeficitsAgentView.as_view(), name='agent-inventory-deficits'),
    path('inventory/arbitrate/', InventoryArbitrationAgentView.as_view(), name='agent-inventory-arbitrate'),
    # Agentes especializados del módulo /coordinator/help-requests
    path('help-requests/<int:pk>/verifiers/', HelpRequestVerifiersAgentView.as_view(), name='agent-help-request-verifiers'),
    path('help-requests/risks/', HelpRequestRisksAgentView.as_view(), name='agent-help-requests-risks'),
    path('help-requests/verification-route/', HelpRequestVerificationRouteAgentView.as_view(), name='agent-help-requests-verification-route'),
    # Agentes especializados del módulo /volunteer-requests
    path('volunteers/intake-ranking/', VolunteerIntakeRankingAgentView.as_view(), name='agent-volunteers-intake-ranking'),
    path('volunteers/intake-risks/', VolunteerIntakeRisksAgentView.as_view(), name='agent-volunteers-intake-risks'),
    path('volunteers/applications/<int:pk>/onboarding/', VolunteerOnboardingAgentView.as_view(), name='agent-volunteer-application-onboarding'),
    # Agentes especializados del módulo /solicitudes
    path('solicitudes/queue/', SolicitudesQueueAgentView.as_view(), name='agent-solicitudes-queue'),
    path('solicitudes/risks/', SolicitudesRisksAgentView.as_view(), name='agent-solicitudes-risks'),
    # Agentes especializados del módulo /colaboradores
    path('collaborators/roster-health/', CollaboratorsRosterHealthAgentView.as_view(), name='agent-collaborators-roster-health'),
    path('collaborators/<int:pk>/matches/', CollaboratorMatchesAgentView.as_view(), name='agent-collaborator-matches'),
    # Agente Briefing de /coordinator
    path('coordinator/briefing/', CoordinatorBriefingAgentView.as_view(), name='agent-coordinator-briefing'),
    # Agente de Salud de /tasks
    path('tasks/health/', TasksHealthAgentView.as_view(), name='agent-tasks-health'),
    # Agente Auditor de /Donation-Incoming
    path('donations/incoming-audit/', IncomingDonationsAuditAgentView.as_view(), name='agent-incoming-donations-audit'),
    # Recomendador real, RAG y Copilot
    path('recommend/', RecommenderView.as_view(), name='agent-recommend'),
    path('knowledge/', KnowledgeManagementView.as_view(), name='agent-knowledge'),
    path('knowledge/reindex/', KnowledgeReindexView.as_view(), name='agent-knowledge-reindex'),
    path('knowledge/<int:pk>/', KnowledgeManagementView.as_view(), name='agent-knowledge-detail'),
    path('copilot/generate/', CopilotView.as_view(), name='agent-copilot-generate'),
]
