from django.db.models.signals import post_save
from django.dispatch import receiver
from users.models import Notification


@receiver(post_save, sender="campaigns.ActivityVolunteer")
def notify_activity_approval(sender, instance, created, **kwargs):
    # Enviar notificación cuando el voluntario es aprobado
    if instance.status == "approved":
        title_text = f"Postulación Aprobada"
        msg_text = f"Tu postulación para la actividad '{instance.activity.title}' de la campaña '{instance.activity.campaign.title}' ha sido aprobada."
        
        # Evitar duplicados si se vuelve a guardar el mismo estado
        exists = Notification.objects.filter(
            user=instance.user,
            notification_type=Notification.NotificationType.ACTIVITY,
            title=title_text,
            is_read=False
        ).exists()
        
        if not exists:
            Notification.objects.create(
                user=instance.user,
                title=title_text,
                message=msg_text,
                notification_type=Notification.NotificationType.ACTIVITY
            )


@receiver(post_save, sender="aid_requests.HelpRequestVerificationAssignment")
def notify_verification_assignment(sender, instance, created, **kwargs):
    # Enviar notificación al verificador/supervisor asignado
    if created:
        title_text = "Nueva Visita de Verificación"
        msg_text = f"Se te ha asignado verificar la solicitud de ayuda '{instance.help_request.title}' en {instance.help_request.ciudad}."
        
        Notification.objects.create(
            user=instance.verifier,
            title=title_text,
            message=msg_text,
            notification_type=Notification.NotificationType.TASK
        )


@receiver(post_save, sender="donations.Donation")
def notify_donation_status_update(sender, instance, created, **kwargs):
    # Enviar notificación al donante cuando su donación física es recibida o aceptada
    if instance.status in ["received", "accepted"]:
        status_label = "recibida" if instance.status == "received" else "aceptada"
        title_text = f"Donación {status_label.capitalize()}"
        
        notes_detail = ""
        if instance.money_amount:
            notes_detail = f" por un valor de {instance.money_amount} Bs"
            
        msg_text = f"Tu donación #{instance.id} ha sido registrada como {status_label}{notes_detail}. ¡Gracias por tu valioso aporte!"
        
        # Evitar duplicados
        exists = Notification.objects.filter(
            user=instance.donor,
            notification_type=Notification.NotificationType.DONATION,
            title=title_text,
            is_read=False
        ).exists()
        
        if not exists:
            Notification.objects.create(
                user=instance.donor,
                title=title_text,
                message=msg_text,
                notification_type=Notification.NotificationType.DONATION
            )


@receiver(post_save, sender="campaigns.CampaignAnnouncement")
def notify_campaign_announcement(sender, instance, created, **kwargs):
    # Enviar notificación a todos los voluntarios inscritos en actividades de la campaña
    if created:
        from campaigns.models import ActivityVolunteer
        
        campaign = instance.campaign
        volunteer_ids = ActivityVolunteer.objects.filter(
            activity__campaign=campaign
        ).values_list("user_id", flat=True).distinct()
        
        notifications = []
        for vol_id in volunteer_ids:
            notifications.append(
                Notification(
                    user_id=vol_id,
                    title=f"Comunicado: {campaign.title}",
                    message=instance.content,
                    notification_type=Notification.NotificationType.ANNOUNCEMENT
                )
            )
        if notifications:
            Notification.objects.bulk_create(notifications)