"""The planet as a ball: places as unit vectors, and flat pictures of small pieces of it."""

import math

import numpy as np

EARTH_KM = 6371.0


def vector(lonlat: np.ndarray) -> np.ndarray:
    lon, lat = np.radians(lonlat[:, 0]), np.radians(lonlat[:, 1])
    return np.column_stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)])


class Frame:
    """The plane that touches the planet at one place; great circles are straight lines on it."""

    def __init__(self, lon: float, lat: float) -> None:
        l, p = math.radians(lon), math.radians(lat)
        self.lon, self.lat = lon, lat
        self.up = np.array([math.cos(p) * math.cos(l), math.cos(p) * math.sin(l), math.sin(p)])
        self.east = np.array([-math.sin(l), math.cos(l), 0.0])
        self.north = np.cross(self.up, self.east)

    def flat(self, lonlat: np.ndarray) -> np.ndarray:
        return self.of(vector(lonlat))

    def of(self, v: np.ndarray) -> np.ndarray:
        depth = np.maximum(v @ self.up, 1e-3)
        return np.column_stack([v @ self.east / depth, v @ self.north / depth]) * EARTH_KM

    def vector(self, xy: np.ndarray) -> np.ndarray:
        v = self.up + (xy[:, :1] * self.east + xy[:, 1:] * self.north) / EARTH_KM
        return v / np.linalg.norm(v, axis=1, keepdims=True)

    def lonlat(self, xy: np.ndarray) -> np.ndarray:
        v = self.vector(xy)
        return np.column_stack([np.degrees(np.arctan2(v[:, 1], v[:, 0])), np.degrees(np.arcsin(np.clip(v[:, 2], -1, 1)))])
