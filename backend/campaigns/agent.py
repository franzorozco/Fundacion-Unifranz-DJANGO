from datetime import date

class CampaignRecommendationAgent:
    """
    Agente Inteligente Heurístico para recomendar voluntarios a Actividades de Campaña.
    Evalúa compatibilidad basado en habilidades, ubicación, experiencia y edad,
    y genera un razonamiento en lenguaje natural.
    """

    def __init__(self, activity, volunteer):
        self.activity = activity
        self.volunteer = volunteer
        self.score = 0
        self.reasoning = []
        self.profile = None

        if hasattr(self.volunteer, 'profile'):
            self.profile = self.volunteer.profile

    def evaluate(self):
        self._evaluate_location()
        self._evaluate_skills()
        self._evaluate_experience()
        self._evaluate_age()
        
        self.score = min(int(self.score), 100)
        
        if self.score >= 85:
            conclusion = f"🤖 Agente Inteligente (Match {self.score}%): Postulante EXCEPCIONAL. "
        elif self.score >= 60:
            conclusion = f"🤖 Agente Inteligente (Match {self.score}%): Postulante MUY ADECUADO. "
        elif self.score >= 40:
            conclusion = f"🤖 Agente Inteligente (Match {self.score}%): Postulante PARCIALMENTE COMPATIBLE. "
        else:
            conclusion = f"🤖 Agente Inteligente (Match {self.score}%): Postulante POCO COMPATIBLE. "

        full_reasoning = conclusion + " ".join(self.reasoning)
        
        return {
            "score": self.score,
            "reasoning": full_reasoning,
            "is_recommended": self.score >= 60
        }

    def _evaluate_location(self):
        # 25 points
        try:
            activity_city = self.activity.location.city if hasattr(self.activity, 'location') else None
        except Exception:
            activity_city = None

        if not activity_city:
            self.score += 25
            self.reasoning.append("La actividad no tiene una ciudad específica.")
            return

        if self.profile and self.profile.ciudad:
            if activity_city.lower().strip() == self.profile.ciudad.lower().strip():
                self.score += 25
                self.reasoning.append(f"Reside en la ciudad de la actividad ({activity_city}).")
            else:
                self.score += 5 
                self.reasoning.append(f"Reside en otra ciudad ({self.profile.ciudad} vs {activity_city}).")
        else:
            self.reasoning.append("No ha especificado su ciudad de residencia.")

    def _evaluate_skills(self):
        # 40 points
        requirements = self.activity.skill_requirements.all()
        
        if not requirements:
            self.score += 40
            self.reasoning.append("La actividad no exige habilidades técnicas específicas.")
            return

        required_skills = [req.skill for req in requirements]
        user_skills = [us.skill for us in self.volunteer.skills.all()]
        
        if not user_skills:
            self.reasoning.append("El voluntario no tiene habilidades registradas.")
            return

        matched_skills = [s for s in required_skills if s in user_skills]
        match_percentage = len(matched_skills) / len(required_skills)
        
        self.score += int(40 * match_percentage)

        if match_percentage == 1.0:
            self.reasoning.append("Cumple con TODAS las habilidades técnicas requeridas.")
        elif match_percentage >= 0.5:
            self.reasoning.append(f"Cumple con la mayoría de habilidades ({len(matched_skills)}/{len(required_skills)}).")
        elif match_percentage > 0:
            self.reasoning.append(f"Cumple parcialmente con las habilidades ({len(matched_skills)}/{len(required_skills)}).")
        else:
            self.reasoning.append("No cumple con las habilidades técnicas requeridas.")

    def _evaluate_experience(self):
        # 20 points
        if self.profile and self.profile.experience_level:
            exp_points = int((self.profile.experience_level / 5.0) * 20)
            self.score += exp_points
            
            if self.profile.experience_level >= 4:
                self.reasoning.append("Demuestra un alto nivel de experiencia previa.")
            elif self.profile.experience_level == 3:
                self.reasoning.append("Tiene experiencia intermedia en voluntariados.")
            else:
                self.reasoning.append("Es perfil junior o principiante.")
        else:
            self.score += 5
            self.reasoning.append("No se pudo evaluar su nivel de experiencia.")

    def _evaluate_age(self):
        # 15 points
        min_age = self.activity.min_age
        max_age = self.activity.max_age

        if not min_age and not max_age:
            self.score += 15
            self.reasoning.append("La actividad no tiene restricciones de edad.")
            return

        if not self.volunteer.fecha_nacimiento:
            self.reasoning.append("El usuario no ha registrado su fecha de nacimiento, no se puede verificar la edad.")
            return

        # Calculate age
        today = date.today()
        birth = self.volunteer.fecha_nacimiento
        age = today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))

        is_valid = True
        if min_age and age < min_age:
            is_valid = False
        if max_age and age > max_age:
            is_valid = False

        if is_valid:
            self.score += 15
            self.reasoning.append(f"Su edad ({age} años) está dentro del rango solicitado.")
        else:
            self.reasoning.append(f"Su edad ({age} años) NO cumple con el rango solicitado (Mínimo {min_age or 'N/A'}, Máximo {max_age or 'N/A'}).")
