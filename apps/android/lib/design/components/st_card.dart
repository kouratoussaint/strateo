import 'package:material_ui/material_ui.dart';

import '../tokens.g.dart';

class StCard extends StatelessWidget {
  const StCard({super.key, required this.child, this.padding = const EdgeInsets.all(StSpace.cardPadding)});

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(padding: padding, child: child),
  );
}
