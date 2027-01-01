{{-- A <void-meter> drawn from server data: `data` (an array or a JSON string) becomes the JSON `data` attribute. Every other attribute passes through as written (max, unit, size, hide-legend, aria-label...). --}}
@props(['data' => null])
<void-meter {{ $attributes }}@if (! is_null($data)) data="{{ is_string($data) ? $data : json_encode($data) }}"@endif></void-meter>
