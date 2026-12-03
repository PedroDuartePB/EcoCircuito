from __future__ import annotations


class CapacityDomainError(Exception):
    """Exceção base de domínio do módulo de capacidade e pontos de coleta."""

    code: str = "CAPACITY_ERROR"

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        if code is not None:
            self.code = code


class InvalidCapacityError(CapacityDomainError):
    code = "INVALID_CAPACITY"


class IncompatibleUnitError(CapacityDomainError):
    code = "INCOMPATIBLE_UNIT"


class InvalidCoordinatesError(CapacityDomainError):
    code = "INVALID_COORDINATES"


class InvalidOpeningHoursError(CapacityDomainError):
    code = "INVALID_OPENING_HOURS"


class InvalidPointInfoError(CapacityDomainError):
    code = "INVALID_POINT_INFO"


class LocationConsistencyConfirmationRequiredError(CapacityDomainError):
    code = "LOCATION_CONSISTENCY_CONFIRMATION_REQUIRED"


class CollectionPointNotFoundError(CapacityDomainError):
    code = "POINT_NOT_FOUND"


class MaterialNotFoundError(CapacityDomainError):
    code = "MATERIAL_NOT_FOUND"


class CapacityOwnershipError(CapacityDomainError):
    code = "POINT_OWNERSHIP_REQUIRED"


class CapacityConflictError(CapacityDomainError):
    code = "CAPACITY_CONFLICT"


class ManagerAssignmentError(CapacityDomainError):
    code = "INVALID_MANAGER_ASSIGNMENT"


class DuplicateManagerAssignmentError(CapacityDomainError):
    code = "MANAGER_ALREADY_ASSIGNED"


class PointRequestNotFoundError(CapacityDomainError):
    code = "REQUEST_NOT_FOUND"


class DuplicatePointRequestError(CapacityDomainError):
    code = "REQUEST_DUPLICATE_PENDING"


class PointRequestAlreadyDecidedError(CapacityDomainError):
    code = "REQUEST_ALREADY_DECIDED"


class InvalidPointRequestError(CapacityDomainError):
    code = "INVALID_POINT_REQUEST"


class CapacityLimitExceededError(CapacityDomainError):
    code = "CAPACITY_LIMIT_EXCEEDED"


class MaxCapacityChangeRestrictedError(CapacityDomainError):
    code = "MAX_CAPACITY_CHANGE_RESTRICTED"


class InvalidOvercapacityReasonError(CapacityDomainError):
    code = "INVALID_OVERCAPACITY_REASON"
