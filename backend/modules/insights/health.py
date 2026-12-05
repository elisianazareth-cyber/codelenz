"""Extract coverage only when an explicit repository coverage report exists."""
import json
import xml.etree.ElementTree as ET
from pathlib import PurePosixPath
from .models import InsightEnvelope

def analyze(repo_url: str, files: dict[str, str]) -> InsightEnvelope:
    for path, content in files.items():
        name = PurePosixPath(path).name.lower()
        try:
            if name == "coverage.xml":
                root = ET.fromstring(content)
                rate = root.attrib.get("line-rate")
                if rate is not None:
                    value = float(rate) * 100
                    return InsightEnvelope(status="ok", data={"coverage_percent": round(value, 2), "coverage_source": path, "coverage_type": "repository coverage report"})
            if name == "coverage.json":
                total = json.loads(content).get("totals", {}).get("percent_covered")
                if isinstance(total, (int, float)):
                    return InsightEnvelope(status="ok", data={"coverage_percent": round(float(total), 2), "coverage_source": path, "coverage_type": "repository coverage report"})
            if name == "lcov.info":
                lines = hit = 0
                for line in content.splitlines():
                    if line.startswith("LF:"): lines += int(line[3:])
                    if line.startswith("LH:"): hit += int(line[3:])
                if lines:
                    return InsightEnvelope(status="ok", data={"coverage_percent": round(hit / lines * 100, 2), "coverage_source": path, "coverage_type": "repository coverage report"})
        except (ValueError, TypeError, ET.ParseError, json.JSONDecodeError):
            continue
    return InsightEnvelope(status="partial", data={"coverage_percent": None, "coverage_source": None, "coverage_type": None}, error="No readable repository coverage report was found; use generated test pass rate when available.")
