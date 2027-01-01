"""Let the staff app use the website's order, store and product APIs.

The mobile app signs staff in with a token (Authorization: Bearer ...). For
/api/admin/ requests carrying a valid staff token, act as that user. Token
requests carry no cookies, so CSRF checks do not apply to them.
"""


class StaffTokenMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path.startswith("/api/admin/") and request.headers.get(
            "Authorization", ""
        ).startswith("Bearer "):
            from .staff_api import user_from_request

            user = user_from_request(request)
            if user is not None:
                request.user = user
                request._dont_enforce_csrf_checks = True
        return self.get_response(request)
