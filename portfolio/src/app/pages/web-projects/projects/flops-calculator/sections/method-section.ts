import { ChangeDetectionStrategy, Component } from '@angular/core';
import { LAWS } from '../engine/laws';

@Component({
  selector: 'app-method-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './method-section.html',
  styleUrl: './method-section.css',
})
export class MethodSection {
  readonly laws = LAWS;
}
