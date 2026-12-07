<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SystemSeal extends Model
{
    protected $table = 'system_seals';

    protected $primaryKey = 'seal_key';

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected $fillable = [
        'seal_key',
        'seal_value',
        'updated_at',
    ];
}
