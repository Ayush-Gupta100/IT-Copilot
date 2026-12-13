"""Internal exceptions for the AI engine client (mapped to API 502s at the boundary)."""


class AIClientError(Exception):
    def __init__(self, message, status_code=None, retryable=False):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.retryable = retryable


class AIServiceUnreachable(AIClientError):
    retryable = True


class AITimeout(AIClientError):
    retryable = True
