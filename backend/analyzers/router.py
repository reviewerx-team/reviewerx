from schemas import Finding, Language
from analyzers.python_analyzer import analyze_python
from analyzers.js_analyzer import analyze_javascript
from analyzers.java_analyzer import analyze_java
from analyzers.cpp_analyzer import analyze_cpp

ANALYZERS = {
    "python": analyze_python,
    "javascript": analyze_javascript,
    "java": analyze_java,
    "cpp": analyze_cpp,
}


def run_analyzer(language: Language, code: str) -> list[Finding]:
    analyzer = ANALYZERS[language]
    return analyzer(code)