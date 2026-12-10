from agents.services.matching_engine import VolunteerMatchingEngine


class CampaignRecommendationAgent:
    """
    Wrapper compatible que delega en `VolunteerMatchingEngine` (motor unificado en agents/services/).
    Evalúa compatibilidad basado en habilidades, ubicación, experiencia y edad.
    """

    def __init__(self, activity, volunteer):
        self.activity = activity
        self.volunteer = volunteer
        self.score = 0
        self.reasoning = []
        self.profile = getattr(self.volunteer, "profile", None)
        self._engine = VolunteerMatchingEngine(
            activity,
            is_campaign_activity=True,
            evaluate_age=True,
        )

    def evaluate(self):
        result = self._engine.evaluate_single(
            self.volunteer,
            recommended_threshold=60,
            heading_style="campaign",
        )
        self.score = result["score"]
        self.reasoning = result["breakdown"]
        return {
            "score": result["score"],
            "reasoning": result["reasoning"],
            "is_recommended": result["is_recommended"],
        }
