package main

// This file exists solely because items.go is frozen (owned by another
// in-flight refactor extracting it into its own server/items package) and
// must not be edited. It calls a handful of symbols unqualified, as if
// they still lived in this same flat package - these four forwarding
// declarations are the minimal seam that keeps items.go compiling
// unmodified now that their real implementations live in server/auth and
// server/payments. Nothing else in this codebase should depend on this
// file; new code should call the auth/payments packages directly.

import (
	"github.com/devnyxie/jinsei-loop/auth"
	"github.com/devnyxie/jinsei-loop/payments"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

func userIDFromContext(c *echo.Context) uuid.UUID {
	return auth.UserIDFromContext(c)
}

func (a *App) detachSeriesFromItem(seriesID uuid.UUID) error {
	return a.Payments.DetachSeriesFromItem(seriesID)
}

type paymentSeriesSuggestion = payments.PaymentSeriesSuggestion

const amountVariesThreshold = payments.AmountVariesThreshold
