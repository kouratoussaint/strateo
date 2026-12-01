import 'package:material_ui/material_ui.dart';

/// Durée effective : nulle si le système demande de réduire les animations.
Duration stDuration(BuildContext context, Duration duration) =>
    MediaQuery.disableAnimationsOf(context) ? Duration.zero : duration;
