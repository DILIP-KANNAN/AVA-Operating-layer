# AVA Technical Documentation (`docs/`)

This directory contains technical design documents, architectural diagrams, and implementation plans.

## Document Directory

1. **[ARCHITECTURE.md](ARCHITECTURE.md)**:
   - System design principles (100% offline, hybrid intent routing, deterministic tool execution).
   - Component interaction flow and audio interlock specifications.
   - Hardware-specific tuning for the Qualcomm Snapdragon 680 and vivo FuntouchOS.

2. **[AVA_PROJECT_CONTEXT.md](AVA_PROJECT_CONTEXT.md)**:
   - Project overview, core objectives, and complete reference state.
   - Comprehensive dependency inventory and Kotlin module catalogue.
   - Known device-specific quirks and workarounds.

3. **[PHASE_2_AGENTIC_PLAN.md](PHASE_2_AGENTIC_PLAN.md)**:
   - Specification for the on-device local LLM engine (`llama.rn`).
   - GBNF constrained grammar design for tool calling.
   - Multi-step execution planning and working memory buffer architecture.

4. **[AVA_INTELLIGENCE_EXTENSION_PLAN.md](AVA_INTELLIGENCE_EXTENSION_PLAN.md)**:
   - Integration plan for screen perception via `AccessibilityService`.
   - Web search retrieval fallback for real-time information.
   - Conversational voice response synthesis.

5. **[SETUP.md](SETUP.md)**:
   - Step-by-step developer environment setup for Windows.
   - Android Studio, SDK, and JDK path configuration.
   - Device connection, build instructions, and troubleshooting.
