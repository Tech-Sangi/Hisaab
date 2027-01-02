"""The wording of every account email, in one place.

Each function returns an Email: subject, plain-text body and, when the email asks the reader to do
something, a button label for the HTML part (mailer.as_html draws the branded card around it). Routes
queue them with `queue()`, which sends after the response, so email never slows a request down and a
failing provider is only logged. No email ever contains a password or a sign-in token other than the
one-time reset link.
"""

from datetime import datetime, timedelta, timezone
from typing import NamedTuple

from fastapi import BackgroundTasks, Request

from .config import settings
from .mailer import send_email

NEPAL = timezone(timedelta(hours=5, minutes=45))
SIGN_IN = "Sign in to Hisaab"


class Email(NamedTuple):
    subject: str
    body: str
    button: str | None = None


def nepal_time(moment: datetime | None = None) -> str:
    """'18 Dec 2026 at 14:05', in Nepal time, the way people in the company read the clock."""
    return (moment or datetime.now(timezone.utc)).astimezone(NEPAL).strftime("%d %b %Y at %H:%M")


def sign_in_link() -> str:
    return f"{settings.app_url.rstrip('/')}/login"


def queue(tasks: BackgroundTasks, request: Request, to: str, email: Email) -> None:
    """Send after the response; tests collect messages in app.state.outbox instead."""
    tasks.add_task(send_email, to, email.subject, email.body, request.app.state.outbox, button=email.button)


def password_reset(name: str, address: str, link: str, minutes: int) -> Email:
    return Email(
        "Reset your Hisaab password",
        f"Hello {name},\n\nWe received a request to reset the password for your Hisaab account ({address}).\n\n"
        f"Choose a new password here. The link works once, for {minutes} minutes:\n{link}\n\n"
        "If you didn't ask for this, ignore this email. Your password stays the same.\n\nHisaab",
        "Choose a new password",
    )


def password_changed_by_reset(name: str, address: str) -> Email:
    return Email(
        "Your Hisaab password was changed",
        f"Hello {name},\n\nThe password for your Hisaab account ({address}) was changed on {nepal_time()}, "
        "Nepal time. You've been signed out on every device.\n\n"
        "If you didn't make this change, contact your company's Owner or Hisaab support straight away.\n\nHisaab",
    )


def password_changed_in_settings(name: str, address: str, is_owner: bool) -> Email:
    tell = "" if is_owner else " and tell your company's Owner"
    return Email(
        "Your Hisaab password was changed",
        f"Hello {name},\n\nThe password for your Hisaab account ({address}) was changed in Settings on "
        f"{nepal_time()}, Nepal time. Other devices were signed out; the one used for the change stays "
        "signed in.\n\n"
        f"If you didn't make this change, choose a new password with Forgot password on the sign-in page{tell} "
        f"straight away:\n{sign_in_link()}\n\nHisaab",
        SIGN_IN,
    )


def password_set_by_owner(name: str, owner_name: str, owner_email: str, company: str) -> Email:
    return Email(
        f"{owner_name} reset your Hisaab password",
        f"Hello {name},\n\n{owner_name} ({owner_email}), an Owner of {company}, set a new password for your "
        f"Hisaab account on {nepal_time()}, Nepal time. You've been signed out on every device.\n\n"
        f"Ask {owner_name} for the new password, or choose your own with Forgot password on the sign-in page:\n"
        f"{sign_in_link()}\n\n"
        f"If you didn't expect this, talk to {owner_name} or another Owner of {company}.\n\nHisaab",
        SIGN_IN,
    )


def added_to_team(name: str, address: str, owner_name: str, company: str, role: str) -> Email:
    return Email(
        f"You've been added to {company} on Hisaab",
        f"Hello {name},\n\n{owner_name} added you to {company} on Hisaab, as {role}.\n\n"
        f"Sign in with this email address ({address}) and the password {owner_name} gives you:\n"
        f"{sign_in_link()}\n\n"
        "After your first sign-in, choose your own password under Settings, then My account.\n\nHisaab",
        SIGN_IN,
    )


def signup_code(name: str, code: str, minutes: int) -> Email:
    return Email(
        f"{code} is your Hisaab code",
        f"Hello {name},\n\nEnter this code in Hisaab to confirm your email and start your free trial:\n\n"
        f"{code}\n\nIt works for {minutes} minutes. If you didn't try to sign up for Hisaab, ignore this email; "
        "no account is created without the code.\n\nHisaab",
    )


def signup_already_registered(address: str) -> Email:
    return Email(
        "Someone tried to sign up with your email",
        f"Hello,\n\nSomeone tried to create a new Hisaab workspace with {address}, which already has an account.\n\n"
        "If that was you, sign in instead, or use Forgot password on the sign-in page. If it wasn't you, nothing "
        f"has changed and you don't need to do anything.\n{sign_in_link()}\n\nHisaab",
        "Sign in",
    )


def welcome(name: str, company: str) -> Email:
    first = name.split()[0] if name.split() else name
    return Email(
        f"Welcome to Hisaab, {first}",
        f"Hello {name},\n\nYour Hisaab workspace for {company} is ready, and you're its Owner.\n\n"
        "Next: add your products, then make your first sale. To give your staff their own sign-in, "
        f"add them under Settings, then Team and roles.\n{sign_in_link()}\n\nHisaab",
        "Open Hisaab",
    )


def account_deleted(name: str, address: str, company: str) -> Email:
    return Email(
        "Your Hisaab account was deleted",
        f"Hello {name},\n\nThe Hisaab account for {address} was deleted on {nepal_time()}, Nepal time. Your name, "
        "email and login are erased, and you've been signed out everywhere.\n\n"
        f"The bills and entries you made stay in the books of {company}, because a business has to keep its "
        "accounting records. They show as made by a former user.\n\n"
        f"If you didn't delete it, talk to an Owner of {company}.\n\nHisaab",
    )


def plan_activated(name: str, company: str, plan: str, ends_on: str, reference: str) -> Email:
    return Email(
        f"Your Hisaab {plan} plan is on",
        f"Hello {name},\n\nWe checked your payment ({reference}) and switched on the {plan} plan for {company}. "
        f"It runs until {ends_on}, Nepal time.\n\n"
        "It doesn't renew by itself. Before it ends we'll remind you in the app, and you can pay again from "
        f"Settings, then Plan.\n{sign_in_link()}\n\nHisaab",
        "Open Hisaab",
    )


def payment_rejected(name: str, company: str, reference: str, reason: str) -> Email:
    return Email(
        "We couldn't confirm your Hisaab payment",
        f"Hello {name},\n\nWe couldn't match payment {reference} for {company} to money received.\n\n"
        f"Reason: {reason}\n\n"
        "If you did pay, send the screenshot again from Settings, then Plan, or reply to this email. Nothing in "
        f"your books has changed.\n{sign_in_link()}\n\nHisaab",
        "Open Hisaab",
    )


# ---- The Tech Sangi admin team (api/routes/admin_team.py) ----------------------------------------------------


def admin_invite(name: str, inviter: str, link: str, hours: int) -> Email:
    return Email(
        "You're invited to the Hisaab admin team",
        f"Hello {name},\n\n{inviter} invited you to the Hisaab admin panel, where the Tech Sangi team checks "
        "payments and manages companies' plans.\n\n"
        f"Accept here. The link works once, for {hours} hours:\n{link}\n\n"
        "You'll set up an authenticator app on your phone (Google or Microsoft Authenticator, Aegis, 1Password) "
        "before you can open the panel. If you weren't expecting this, ignore this email; nothing changes "
        "unless the link is used.\n\nHisaab",
        "Accept the invitation",
    )


def admin_joined(inviter_name: str, name: str, address: str) -> Email:
    return Email(
        f"{name} joined the Hisaab admin team",
        f"Hello {inviter_name},\n\n{name} ({address}) accepted your invitation and set up an authenticator on "
        f"{nepal_time()}, Nepal time. They can now open the admin panel.\n\n"
        "If you didn't invite them, remove their access under Admin team in the panel straight away.\n\nHisaab",
    )


def admin_access_removed(name: str, by: str, reason: str) -> Email:
    return Email(
        "Your Hisaab admin access was removed",
        f"Hello {name},\n\n{by} removed your access to the Hisaab admin panel on {nepal_time()}, Nepal time.\n"
        f"Reason given: {reason}\n\nYour own Hisaab sign-in is unchanged.\n\nHisaab",
    )


def admin_authenticator_reset(name: str, by: str) -> Email:
    return Email(
        "Your Hisaab admin authenticator was reset",
        f"Hello {name},\n\n{by} reset the authenticator for your Hisaab admin access on {nepal_time()}, Nepal "
        "time. Your old codes and recovery codes no longer work.\n\n"
        "Sign in and open the admin panel to set up an authenticator on your new phone; the panel stays closed "
        f"until you do.\n{sign_in_link()}\n\n"
        "If you didn't ask for this, tell the Tech Sangi team straight away.\n\nHisaab",
        SIGN_IN,
    )
