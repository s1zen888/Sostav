import numpy as np
import pytest

from pipeline.pick import biggest_shift, single_good


def make(first, last):
    """comp [2, 2 years, countries, 3 groups] where only SELLS is filled."""
    c = np.zeros((2, 2, len(first), 3))
    c[0, 0], c[0, 1] = first, last
    return c


def test_single_good_threshold():
    c = make([[0, 0, 0]] * 4, [[69, 31, 0], [70, 30, 0], [0, 5, 95], [0, 0, 0]])
    assert single_good(c, 1) == [(2, 2, pytest.approx(0.95)), (1, 0, pytest.approx(0.70))]


def test_full_shift_is_one():
    c = make([[1, 0, 0], [1, 1, 0]], [[0, 9, 0], [1, 1, 0]])
    assert biggest_shift(c, np.array([2e7, 2e7])) == [(0, pytest.approx(1.0)), (1, pytest.approx(0.0))]


def test_small_countries_are_skipped():
    c = make([[1, 0, 0]] * 2, [[0, 1, 0]] * 2)
    assert [i for i, _ in biggest_shift(c, np.array([9.9e6, 1.0e7]))] == [1]


def test_country_without_early_data_is_skipped():
    c = make([[0, 0, 0]], [[1, 0, 0]])
    assert biggest_shift(c, np.array([5e7])) == []
