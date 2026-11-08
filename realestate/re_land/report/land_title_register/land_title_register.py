"""Plots with the mauza / square / killa / khasra they stand on and their title status (realestate.land_reports.land_title_register)."""

from realestate.land_reports import land_title_register


def execute(filters=None):
	return land_title_register(filters)
