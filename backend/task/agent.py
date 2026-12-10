from agents.services.matching_engine import VolunteerMatchingEngine


class VolunteerRecommendationAgent:
    """
    Wrapper compatible que delega en `VolunteerMatchingEngine` (motor unificado en agents/services/).
    Evalúa compatibilidad basado en habilidades, ubicación y experiencia.
    """

    def __init__(self, task, volunteer):
        self.task = task
        self.volunteer = volunteer
        self.score = 0
        self.reasoning = []
        self.profile = getattr(self.volunteer, "profile", None)
        self._engine = VolunteerMatchingEngine(
            task,
            is_campaign_activity=False,
            evaluate_age=False,
        )

    def evaluate(self):
        result = self._engine.evaluate_single(
            self.volunteer,
            recommended_threshold=80,
            heading_style="task",
        )
        self.score = result["score"]
        self.reasoning = result["breakdown"]
        return {
            "score": result["score"],
            "reasoning": result["reasoning"],
            "is_recommended": result["is_recommended"],
        }
